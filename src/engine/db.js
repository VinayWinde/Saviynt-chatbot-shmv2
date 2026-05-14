import alasql from 'alasql';
import * as XLSX from 'xlsx';
window.alasql = alasql;

export const initDatabaseFromExcel = async (fileUrls) => {
  for (const url of fileUrls) {
    try {
      const tableName = url.split('/').pop().split('.')[0].toLowerCase();
      const response = await fetch(url);
      const arrayBuffer = await response.arrayBuffer();
      const workbook = XLSX.read(new Uint8Array(arrayBuffer), { type: 'array' });
      const rawData = XLSX.utils.sheet_to_json(workbook.Sheets[workbook.SheetNames[0]]);

      const cleanedData = rawData.map(row => {
        const newRow = {};
        Object.keys(row).forEach(key => {
          let val = row[key];
          
          // 1. Strip quotes (Common in Saviynt CSV/Excel exports)
          if (typeof val === 'string') {
            val = val.trim().replace(/^'|'$/g, "");
          }
          
          // 2. Normalize Numeric Keys and Statuses
          // This ensures JOIN logic (e.g. 1 = 1) works instead of (1 = "1")
          const upperKey = key.toUpperCase();
          if ((upperKey.includes('KEY') || upperKey.includes('ID') || upperKey.includes('STATUS') || upperKey.includes('RISK')) && !isNaN(val) && val !== "") {
            val = Number(val);
          }
          
          newRow[upperKey] = val;
        });
        return newRow;
      });

      alasql(`CREATE TABLE IF NOT EXISTS ${tableName}`);
      alasql.tables[tableName].data = cleanedData;
      console.log(`✅ [${tableName}] Loaded with full metadata integrity.`);
    } catch (err) { console.error(`❌ Load error: ${url}`, err); }
  }
};

export const runQuery = (sql) => {
  try {
    // UPDATED REGEX: Must include ALL 12 tables for the production schema
    const tableRegex = /\b(USERS|ACCOUNTS|USER_ACCOUNTS|ENDPOINTS|SECURITYSYSTEMS|ENTITLEMENT_VALUES|ACCOUNT_ENTITLEMENTS1|ROLES|ROLE_ENTITLEMENTS|ARS_REQUESTS|ARSTASKS|SODRISKS)\b/gi;
    
    const normalizedSql = sql.replace(tableRegex, (match) => match.toLowerCase());

    const result = alasql(normalizedSql);
    console.log("SQL Results:", result);
    
    return { success: true, data: result };
  } catch (err) {
    console.error("SQL Error:", err.message);
    return { success: false, error: err.message };
  }
};