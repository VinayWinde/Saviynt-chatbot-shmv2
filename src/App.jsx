import { useCallback, useEffect, useRef, useState } from "react";
import CopyBtn from "./components/CopyBtn";
import { DATA_SYSTEM, SQL_SYSTEM } from "./constants/prompts";
import ResultCard from "./components/ResultCard";
import TypeBadge from "./components/TypeBadge";
import { SCHEMA_TABLES, SUGGESTIONS } from "./constants/saviyntData";
import { openRouterCall } from "./api/openRouterApi";
import "./App.css";
import { initDatabaseFromExcel, runQuery } from "./engine/db";

function parseJSON(raw) {
  if (!raw) return null;
  let text = raw.trim().replace(/^```json\s*/i, "").replace(/^```\s*/i, "").replace(/\s*```$/i, "").trim();
  try { return JSON.parse(text); } catch {}
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start !== -1 && end > start) {
    try { return JSON.parse(text.slice(start, end + 1)); } catch {}
  }
  return null;
}

export default function App() {
  const [msgs, setMsgs] = useState([{ id: 0, role: "bot", type: "welcome" }]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState("chat");
  const [dbReady, setDbReady] = useState(false); // New State

  const bottomRef = useRef(null);
  const idRef = useRef(1);
  // This tracks which table data is currently being shown in the modal
const [activeTableData, setActiveTableData] = useState({ name: null, rows: [] });

// The logic to fetch data when a card is clicked
const handleSchemaClick = (tableName) => {
  const result = runQuery(`SELECT * FROM ${tableName} LIMIT 25`);
  if (result.success) {
    setActiveTableData({ name: tableName, rows: result.data });
  }
};

  // Requirement: Load Excel data into AlaSQL on Startup
 // Requirement: Load all 12 Excel files into AlaSQL on Startup
  useEffect(() => {
    const bootstrap = async () => {
      try {
        await initDatabaseFromExcel([
          '/users.xlsx', 
          '/accounts.xlsx', 
          '/user_accounts.xlsx',         // Added
          '/endpoints.xlsx', 
          '/entitlement_values.xlsx',
          '/account_entitlements1.xlsx', // Added
          '/securitysystems.xlsx',
          '/roles.xlsx',
          '/role_entitlements.xlsx',      // Added
          '/ars_requests.xlsx',
          '/arstasks.xlsx',
          '/sodrisks.xlsx'               // Added
        ]);
        setDbReady(true);
      } catch (err) {
        console.error("Initialization failed", err);
      }
    };
    bootstrap();
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [msgs]);

  const patch = useCallback((id, delta) => {
    setMsgs((prev) => prev.map((m) => (m.id === id ? { ...m, ...delta } : m)));
  }, []);

  const send = useCallback(
    async (text) => {
      const question = (text || input).trim();
      if (!question || busy) return;

      setInput("");
      setBusy(true);

      const userId = idRef.current++;
      const botId = idRef.current++;

      setMsgs((prev) => [
        ...prev,
        { id: userId, role: "user", text: question },
        { id: botId, role: "bot", type: "loading" }
      ]);

      try {
        // --- STAGE 1: SQL GENERATION (Double-Pass Optimization) ---
        const rawSql = await openRouterCall(SQL_SYSTEM, question, 3000);
        const sqlResult = parseJSON(rawSql);

        if (!sqlResult?.sql) {
          patch(botId, { type: "error", text: "Could not generate SQL. Try rephrasing." });
          return;
        }

        // --- STAGE 2: OPTIMIZATION PASS (AlaSQL Refinement) ---
        const optPrompt = `Refine this SQL specifically for AlaSQL syntax. Return ONLY JSON with { "sql": "..." }. \nSQL: ${sqlResult.sql}`;
        const rawOptSql = await openRouterCall(SQL_SYSTEM, optPrompt, 1000);
        const optResult = parseJSON(rawOptSql);
        const finalSQL = optResult?.sql || sqlResult.sql;

        // Immediately update UI with the Generated SQL (Requirement Met)
        patch(botId, {
          type: "result",
          answer: sqlResult.answer || "Query generated successfully.",
          sql: finalSQL,
          query_type: sqlResult.query_type || "user_access",
          complexity: sqlResult.complexity || "medium",
          tables_used: sqlResult.tables_used || [],
          columns: [],
          rows: [],
          dataLoading: true
        });

        // --- STAGE 3: REAL DATA EXECUTION (AlaSQL) ---
       // --- STAGE 3: REAL DATA EXECUTION ---
setTimeout(() => {
  const execution = runQuery(finalSQL);
  
  if (execution.success) {
    const data = execution.data || [];
    
    // 1. Extract Columns
    // If no rows, we try to fallback to columns defined in the AI's JSON result
    const cols = data.length > 0 ? Object.keys(data[0]) : (sqlResult.columns || []);
    
    // 2. Clean/Flatten rows for React safety
    const safeRows = data.map(row => {
      const cleanRow = {};
      Object.keys(row).forEach(key => {
        const val = row[key];
        cleanRow[key] = (typeof val === 'object' && val !== null) 
          ? JSON.stringify(val) 
          : val;
      });
      return cleanRow;
    });

    // 3. Final Patch with "No Data" handling
    patch(botId, {
      type: "result",
      // If no rows found, update the answer to tell the user
      answer: safeRows.length > 0 
        ? (sqlResult.answer || "Here is the data I retrieved:") 
        : "I successfully generated the SQL, but there are no records in the Excel data that match those specific filters.",
      sql: finalSQL,
      columns: cols,
      rows: safeRows,
      query_type: sqlResult.query_type || "general",
      complexity: sqlResult.complexity || "low",
      tables_used: sqlResult.tables_used || [],
      dataLoading: false
    });

  } else {
    // 4. Handle SQL syntax/execution errors
    patch(botId, { 
      type: "error", 
      text: "SQL Execution Error: " + execution.error,
      dataLoading: false 
    });
  }
}, 800); // Slight delay for futuristic feel

      } catch (err) {
        patch(botId, { type: "error", text: err.message });
      } finally {
        setBusy(false);
      }
    },
    [input, busy, patch]
  );

  // ... (Rest of your component logic for onKeyDown, tab switching, and return statement remains exactly the same)
  const onKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  };

  const results = msgs.filter((m) => m.type === "result");

  return (
    <div className="app">
      <header className="header">
        <div className="brand">
          <div className="logo">🔐</div>
          <div>
            <h1 className="brand-title">SaviBot</h1>
            <p>{dbReady ? "🟢 System Live" : "🟡 Loading Data..."}</p>
          </div>
        </div>

        <nav>
          {["chat", "history", "schema"].map((item) => (
            <button
              key={item}
              className={tab === item ? "active" : ""}
              onClick={() => setTab(item)}
            >
              {item}
            </button>
          ))}
        </nav>
      </header>

      {/* The rest of your return statement stays 100% identical */}
      {tab === "chat" && (
        <>
          <main className="chat-area">
            {msgs.map((m) => (
              <div key={m.id}>
                {m.role === "user" && (
                  <div className="user-row">
                    <div className="user-msg">{m.text}</div>
                  </div>
                )}
                {m.role === "bot" && m.type === "welcome" && (
                  <div className="bot-row">
                    <div className="bot-avatar">🔐</div>
                    <div className="bot-msg">
                      Hello! I am <strong>SaviyntBot</strong>. Ask me about users,
                      accounts, endpoints, entitlements, SoD risks, privileged
                      access, or provisioning requests.
                    </div>
                  </div>
                )}
                {m.role === "bot" && m.type === "loading" && (
                  <div className="bot-row">
                    <div className="bot-avatar">🔐</div>
                    <div className="bot-msg">Generating SQL...</div>
                  </div>
                )}
                {m.role === "bot" && m.type === "result" && (
                  <div className="bot-row">
                    <div className="bot-avatar">🔐</div>
                    <ResultCard msg={m} />
                  </div>
                )}
                {m.role === "bot" && m.type === "error" && (
                  <div className="bot-row">
                    <div className="bot-avatar error">!</div>
                    <div className="error-box">{m.text}</div>
                  </div>
                )}
              </div>
            ))}
            <div ref={bottomRef} />
          </main>
          <footer className="input-area">
            <div>
              <textarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={onKeyDown}
                placeholder="Ask about users, endpoints, SoD risks..."
                disabled={busy}
              />
              <button disabled={busy || !input.trim()} onClick={() => send()}>
                {busy ? "..." : "Send →"}
              </button>
            </div>
            <p>Powered by OpenRouter · Real-time AlaSQL Execution</p>
          </footer>
        </>
      )}
      {/* ... keep history and schema tabs same ... */}
      {tab === "history" && (
        <main className="page">
          <h2>Query History</h2>
          {results.length === 0 ? <p>No queries yet.</p> : 
            results.slice().reverse().map((r, i) => (
              <div className="history-card" key={r.id}>
                <div><span>#{results.length - i}</span><TypeBadge type={r.query_type} /></div>
                <p>{r.answer}</p>
                <CopyBtn text={r.sql} />
              </div>
          ))}
        </main>
      )}
      {tab === "schema" && (
  <main className="page">
    <div className="schema-intro">
      <h2>Schema Reference</h2>
      <p>Select a table card below to browse live data from your Excel files.</p>
    </div>

    {/* LIVE DATA MODAL OVERLAY */}
    {activeTableData.name && (
      <div className="modal-overlay" onClick={() => setActiveTableData({ name: null, rows: [] })}>
        <div className="modal-content" onClick={e => e.stopPropagation()}>
          <div className="modal-header">
            <h3>📂 Live Data Preview: {activeTableData.name.toUpperCase()}</h3>
            <button className="close-btn" onClick={() => setActiveTableData({ name: null, rows: [] })}>×</button>
          </div>
          <div className="modal-body">
            {activeTableData.rows.length > 0 ? (
              <div className="table-responsive">
                <table>
                  <thead>
                    <tr>
                      {Object.keys(activeTableData.rows[0]).map(key => (
                        <th key={key}>{key}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {activeTableData.rows.map((row, i) => (
                      <tr key={i}>
                        {Object.values(row).map((val, j) => (
                          <td key={j}>{val === null ? "NULL" : String(val)}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="no-data-msg">No records found in this table.</div>
            )}
          </div>
        </div>
      </div>
    )}

    {/* INTERACTIVE SCHEMA CARDS */}
    <div className="schema-grid">
      {SCHEMA_TABLES.map((t) => (
        <div 
          className="schema-card interactive" 
          key={t.name} 
          onClick={() => handleSchemaClick(t.name)}
          title="Click to view records"
        >
          <div className="card-header">
            <h3>{t.name}</h3>
            <span className="view-icon">👁️</span>
          </div>
          <p>{t.desc}</p>
          <div className="cols-list">
            {t.cols.map((c) => <code key={c}>{c}</code>)}
          </div>
        </div>
      ))}
    </div>
  </main>
)}
    </div>
  );
}