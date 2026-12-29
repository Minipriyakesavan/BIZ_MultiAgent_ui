
import { useEffect, useRef, useState } from "react";
import {
  Bot,
  Plus,
  Send,
  Search,
  MessageSquare,
  Building2,
  Globe,
  MapPin,
  Sparkles,
  LoaderCircle,
  Menu,
  X,
  Trash2,
  Copy,
  Check,
  Download,
  MoreHorizontal,
  Clock3,
} from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { downloadReportPdf, reportText } from "./reportPdf";
import "./App.css";

const createSession = (mode = "research") => ({
  id: Date.now() + Math.random(),
  title: "New conversation",
  mode,
  messages: [],
  createdAt: new Date().toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  }),
});

// Chat history is kept in this browser, so it survives refresh and restart.
const STORAGE_KEY = "bizresearch.chats";

const loadChats = () => {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (Array.isArray(saved?.sessions) && saved.sessions.length > 0) return saved;
  } catch {
    // Missing or damaged data: start fresh.
  }
  const fresh = createSession();
  return { sessions: [fresh], activeSessionId: fresh.id };
};

// Same rule as the backend: English unless the user writes Tamil/Tanglish.
const isTamil = (text = "") =>
  /[\u0B80-\u0BFF]|\b(pannu|pannunga|panni|venum|sollu|sollunga|kudu|enna|epdi|irukka|irukku|theda|thedi|la iruka)\b/i.test(text);

const COUNT_OPTIONS = [3, 5, 10, 15, 20, 50];
const MAX_COUNT = 50;

// "Find 5 AI companies", "top 10 startups", "10 companies venum" -> number, else null.
const findCount = (text) => {
  const match =
    text.match(/\b(\d{1,3})\b(?=(?:\s+[A-Za-z&/-]+){0,4}?\s+(?:compan|startup|firm))/i) ||
    text.match(/\b(?:top|find|list)\s+(?:me\s+)?(\d{1,3})\b/i);
  const count = match ? Number(match[1]) : 0;
  return count > 0 ? Math.min(count, MAX_COUNT) : null;
};

// Reads one JSON event per line from /research/stream.
async function readResearchStream(response, onProgress) {
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop();

    for (const line of lines) {
      const event = JSON.parse(line);
      if (event.type === "progress") onProgress(event.message);
      if (event.type === "error") throw new Error(event.message);
      if (event.type === "result") return event.data;
    }
  }

  throw new Error("Connection closed before the research finished.");
}

function App() {
  const [saved] = useState(loadChats);
  const [sessions, setSessions] = useState(saved.sessions);
  const [activeSessionId, setActiveSessionId] = useState(saved.activeSessionId);
  const [message, setMessage] = useState("");
  const [loadingId, setLoadingId] = useState(null);
  const [progress, setProgress] = useState([]);
  const [elapsed, setElapsed] = useState(0);
  const [openMenuId, setOpenMenuId] = useState(null);
  const loading = loadingId !== null;
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const chatEndRef = useRef(null);

  useEffect(() => {
    if (activeSessionId === null && sessions.length > 0) {
      setActiveSessionId(sessions[0].id);
    }
  }, [activeSessionId, sessions]);

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ sessions, activeSessionId })
      );
    } catch (error) {
      console.warn("Could not save chat history:", error);
    }
  }, [sessions, activeSessionId]);

  const activeSession = sessions.find(
    (session) => session.id === activeSessionId
  );

  // Close the 3-dot menu on outside click or Escape.
  useEffect(() => {
    const close = (event) => {
      if (event.type === "keydown" && event.key !== "Escape") return;
      if (event.type === "click" && event.target.closest(".history-actions")) return;
      setOpenMenuId(null);
    };
    window.addEventListener("click", close);
    window.addEventListener("keydown", close);
    return () => {
      window.removeEventListener("click", close);
      window.removeEventListener("keydown", close);
    };
  }, []);

  // Timer shown while research is running.
  useEffect(() => {
    if (!loading) return;
    const timer = setInterval(() => setElapsed((value) => value + 1), 1000);
    return () => clearInterval(timer);
  }, [loading]);

  const messages = activeSession?.messages || [];
  const mode = activeSession?.mode || "research";

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading, progress]);

  const updateSession = (id, updater) => {
    setSessions((previous) =>
      previous.map((session) =>
        session.id === id ? updater(session) : session
      )
    );
  };

  const newChat = (selectedMode = "research") => {
    const session = createSession(selectedMode);

    setSessions((previous) => [session, ...previous]);
    setActiveSessionId(session.id);
    setMessage("");
  };

  const switchMode = (selectedMode) => {
    if (!activeSession) return;

    updateSession(activeSession.id, (session) => ({
      ...session,
      mode: selectedMode,
    }));
  };

  const deleteSession = (id) => {
    const remaining = sessions.filter((session) => session.id !== id);

    if (remaining.length === 0) {
      const fresh = createSession();
      setSessions([fresh]);
      setActiveSessionId(fresh.id);
      return;
    }

    setSessions(remaining);

    if (activeSessionId === id) {
      setActiveSessionId(remaining[0].id);
    }
  };

  const sendMessage = async (text = message, chosenCount = null) => {
    let query = text.trim();

    if (!query || loading || !activeSession) return;

    const sessionId = activeSession.id;
    const currentMode = activeSession.mode;

    const userMessage = {
      id: Date.now(),
      role: "user",
      content: chosenCount ? `${chosenCount} companies` : query,
    };

    // Is the agent waiting for "how many companies?"
    const last = activeSession.messages[activeSession.messages.length - 1];
    const pending = last?.type === "ask_count" ? last : null;
    const typedCount = /^\d{1,3}(\s*compan\w*)?$/i.test(query)
      ? Math.min(parseInt(query, 10), MAX_COUNT)
      : null;
    let count = chosenCount || (pending && typedCount) || null;
    if (pending && count) query = pending.task;

    updateSession(sessionId, (session) => ({
      ...session,
      title:
        session.messages.length === 0
          ? query.slice(0, 45) + (query.length > 45 ? "..." : "")
          : session.title,
      messages: [...session.messages, userMessage],
    }));

    setMessage("");
    setLoadingId(sessionId);
    setProgress([]);
    setElapsed(0);

    // Only a new search goes to research. Everything else is answered in this
    // chat, using the conversation so far.
    const asksForSearch =
      /(compan|startup|firm)/i.test(query) &&
      /\b(find|search|research|list|identify|in|near|around|venum|theda|thedu)\b/i.test(query) &&
      !/\b(these|those|them|above|compare|which|why)\b/i.test(query);
    const useResearch =
      currentMode === "research" && (Boolean(pending && count) || asksForSearch);

    const history = activeSession.messages
      .filter((m) => m.type !== "error" && m.type !== "ask_count")
      .map((m) => ({
        role: m.role,
        content:
          m.type === "research"
            ? `Research results for "${m.task}":\n${
                reportText(m.data) || "No verified companies were found."
              }`
            : m.content,
      }));

    if (useResearch) {
      count = count || findCount(query);

      // No number given: ask first. Nothing is sent to the backend yet.
      if (!count) {
        updateSession(sessionId, (session) => ({
          ...session,
          messages: [
            ...session.messages,
            { id: Date.now() + 1, role: "assistant", type: "ask_count", task: query },
          ],
        }));
        setLoadingId(null);
        return;
      }
    }


    try {
      const response = await fetch(useResearch ? "/research/stream" : "/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          useResearch
            ? { task: query, requested_company_count: count }
            : { message: query, history }
        ),
      });

      if (!response.ok) {
        const failure = await response.json().catch(() => ({}));
        throw new Error(
          typeof failure.detail === "string"
            ? failure.detail
            : "The request could not be completed."
        );
      }

      let assistantMessage;

      if (useResearch) {
        const data = await readResearchStream(response, (step) =>
          setProgress((previous) => [...previous, step])
        );
        assistantMessage = {
          id: Date.now() + 1,
          role: "assistant",
          type: "research",
          task: query,
          data,
        };
      } else {
        const data = await response.json();
        assistantMessage = {
          id: Date.now() + 1,
          role: "assistant",
          type: "chat",
          content: data.ai_response || "No response received.",
        };
      }

      updateSession(sessionId, (session) => ({
        ...session,
        messages: [...session.messages, assistantMessage],
      }));
    } catch (error) {
      updateSession(sessionId, (session) => ({
        ...session,
        messages: [
          ...session.messages,
          {
            id: Date.now() + 2,
            role: "assistant",
            type: "error",
            content:
              error.message ||
              "Unable to connect to the backend. Please try again.",
          },
        ],
      }));
    } finally {
      setLoadingId(null);
    }
  };

  return (
    <div className="app-shell">
      <aside className={`sidebar ${sidebarOpen ? "open" : "closed"}`}>
        <div className="sidebar-top">
          <div className="brand">
            <div className="brand-icon">
              <Sparkles size={21} />
            </div>

            {sidebarOpen && (
              <div className="brand-name">
                <strong>BizResearch</strong>
                <span>AI Assistant</span>
              </div>
            )}
          </div>

          <button
            className="icon-button sidebar-toggle"
            onClick={() => setSidebarOpen(!sidebarOpen)}
            title="Toggle sidebar"
          >
            {sidebarOpen ? <X size={18} /> : <Menu size={18} />}
          </button>
        </div>

        <button
          className="new-chat-button"
          onClick={() => newChat()}
          title="New chat"
        >
          <Plus size={18} />
          {sidebarOpen && <span>New chat</span>}
        </button>

        {sidebarOpen && (
          <>
            <div className="sidebar-section">
              <span className="section-label">WORKSPACE</span>

              <button
                className={`nav-item ${mode === "chat" ? "active" : ""}`}
                onClick={() => switchMode("chat")}
              >
                <MessageSquare size={17} />
                <span>AI Chat</span>
              </button>

              <button
                className={`nav-item ${mode === "research" ? "active" : ""}`}
                onClick={() => switchMode("research")}
              >
                <Search size={17} />
                <span>Company Research</span>
              </button>
            </div>

            <div className="sidebar-history">
              <div className="history-heading">
                <span className="section-label">CHAT HISTORY</span>
                <Clock3 size={14} />
              </div>

              {sessions.map((session) => (
                <div
                  className={`history-row ${
                    session.id === activeSessionId ? "selected" : ""
                  }`}
                  key={session.id}
                >
                  <button
                    className="history-item"
                    onClick={() => {
                      setActiveSessionId(session.id);
                      setMessage("");
                    }}
                  >
                    {session.mode === "research" ? (
                      <Search size={15} />
                    ) : (
                      <MessageSquare size={15} />
                    )}

                    <span>{session.title}</span>
                  </button>

                  <div className="history-actions">
                    <button
                      className="menu-trigger"
                      title="More options"
                      aria-label="More options"
                      onClick={() =>
                        setOpenMenuId(openMenuId === session.id ? null : session.id)
                      }
                    >
                      <MoreHorizontal size={16} />
                    </button>

                    {openMenuId === session.id && (
                      <div className="chat-menu">
                        <button
                          onClick={() => {
                            setOpenMenuId(null);
                            if (window.confirm(`Delete "${session.title}"?`)) {
                              deleteSession(session.id);
                            }
                          }}
                        >
                          <Trash2 size={14} />
                          Delete
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ))}

              {sessions.length === 0 && (
                <p className="empty-history">
                  Your conversations will appear here.
                </p>
              )}
            </div>

            <div className="sidebar-footer">
              <div className="user-avatar">AI</div>
              <div>
                <strong>Research Workspace</strong>
                <span>AI Business Automation</span>
              </div>
            </div>
          </>
        )}
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            {!sidebarOpen && (
              <button
                className="icon-button"
                onClick={() => setSidebarOpen(true)}
              >
                <Menu size={19} />
              </button>
            )}

            <span className="breadcrumb">Workspace</span>
            <span className="breadcrumb-separator">/</span>

            <strong>
              {mode === "research" ? "Company Research" : "AI Chat"}
            </strong>
          </div>

          <div className="connection-status">
            <span className="status-dot" />
            Backend configured
          </div>
        </header>

        <section className="chat-area">
          {messages.length === 0 ? (
            <div className="welcome-screen">
              <div className="welcome-icon">
                <Sparkles size={30} />
              </div>

              <span className="eyebrow">AI BUSINESS AUTOMATION</span>

              <h1>
                {mode === "research"
                  ? "Research smarter with AI."
                  : "What can I help you with?"}
              </h1>

              <p className="welcome-description">
                {mode === "research"
                  ? "Discover companies, verify their official websites and office locations, and generate business insights."
                  : "Ask questions, explore ideas, and get help from your AI assistant."}
              </p>

              <div className="mode-switch">
                <button
                  className={mode === "chat" ? "selected" : ""}
                  onClick={() => switchMode("chat")}
                >
                  <MessageSquare size={16} />
                  AI Chat
                </button>

                <button
                  className={mode === "research" ? "selected" : ""}
                  onClick={() => switchMode("research")}
                >
                  <Building2 size={16} />
                  Research
                </button>
              </div>

              <div className="suggestion-grid">
                {(mode === "research"
                  ? [
                      "Find 5 AI and GenAI companies in Chennai",
                      "Find AI startups in Bangalore",
                      "Research GenAI companies in India",
                    ]
                  : [
                      "Explain RAG architecture",
                      "What is multi-agent orchestration?",
                      "Help me with Python",
                    ]
                ).map((item) => (
                  <button
                    className="suggestion-card"
                    key={item}
                    onClick={() => sendMessage(item)}
                  >
                    <span>{item}</span>
                    <Send size={15} />
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="messages-container">
              {messages.map((item) => (
                <div
                  className={`message-row ${item.role}`}
                  key={item.id}
                >
                  {item.role === "assistant" && (
                    <div className="message-avatar">
                      <Bot size={19} />
                    </div>
                  )}

                  <div className="message-content">
                    {item.role === "user" ? (
                      <div className="user-bubble">{item.content}</div>
                    ) : item.type === "research" ? (
                      <ResearchResults
                        data={item.data}
                        tamil={isTamil(item.task)}
                      />
                    ) : item.type === "ask_count" ? (
                      <div className="assistant-bubble">
                        <p>
                          {isTamil(item.task)
                            ? "😊 Ethana companies venum?"
                            : "😊 How many companies would you like me to find?"}
                        </p>
                        <div className="count-options">
                          {COUNT_OPTIONS.map((option) => (
                            <button
                              key={option}
                              disabled={
                                loading || item !== messages[messages.length - 1]
                              }
                              onClick={() => sendMessage(item.task, option)}
                            >
                              {option}
                            </button>
                          ))}
                        </div>
                        <CustomCount
                          disabled={
                            loading || item !== messages[messages.length - 1]
                          }
                          onSubmit={(count) => sendMessage(item.task, count)}
                        />
                      </div>
                    ) : (
                      <div className="reply-block">
                        <div
                          className={`assistant-bubble ${
                            item.type === "error" ? "error" : ""
                          }`}
                        >
                          <ReactMarkdown remarkPlugins={[remarkGfm]}>
                            {item.content}
                          </ReactMarkdown>
                        </div>
                        {item.role === "assistant" && item.type !== "error" && (
                          <CopyButton text={item.content} />
                        )}
                      </div>
                    )}
                  </div>
                </div>
              ))}

              {loadingId === activeSessionId && (
                <div className="message-row assistant">
                  <div className="message-avatar">
                    <Bot size={19} />
                  </div>

                  <div className="loading-bubble">
                    <div className="loading-head">
                      <LoaderCircle className="spin" size={18} />
                      <span>
                        {progress.length
                          ? progress[progress.length - 1]
                          : "Thinking... 🤔"}
                      </span>
                      <small>{elapsed}s</small>
                    </div>

                    {progress.length > 1 && (
                      <ul className="progress-log">
                        {progress.slice(-7, -1).map((step, index) => (
                          <li key={`${progress.length}-${index}`}>{step}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              )}

              <div ref={chatEndRef} />
            </div>
          )}
        </section>

        <footer className="composer-area">
          <div className="composer">
            <textarea
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              onKeyDown={(event) => {
                if (
                  event.key === "Enter" &&
                  !event.shiftKey
                ) {
                  event.preventDefault();
                  sendMessage();
                }
              }}
              placeholder={
                mode === "research"
                  ? "Describe the companies you want to research..."
                  : "Message your AI assistant..."
              }
              rows={1}
              disabled={loading}
            />

            <button
              className="send-button"
              onClick={() => sendMessage()}
              disabled={!message.trim() || loading}
              title="Send message"
            >
              {loading ? (
                <LoaderCircle className="spin" size={19} />
              ) : (
                <Send size={18} />
              )}
            </button>
          </div>

          <div className="composer-bottom">
            <div className="composer-mode">
              {mode === "research" ? (
                <>
                  <Search size={13} />
                  Company Research
                </>
              ) : (
                <>
                  <MessageSquare size={13} />
                  AI Chat
                </>
              )}
            </div>

            <span>AI responses may need verification.</span>
          </div>
        </footer>
      </main>
    </div>
  );
}

function CopyButton({ text }) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      window.alert("Copy failed. Please select the text and copy it.");
    }
  };

  return (
    <button type="button" className="action-button" onClick={copy}>
      {copied ? <Check size={14} /> : <Copy size={14} />}
      {copied ? "Copied" : "Copy"}
    </button>
  );
}

// Lets the user enter any number from 1 to MAX_COUNT.
function CustomCount({ disabled, onSubmit }) {
  const [value, setValue] = useState("");
  const count = Number(value);
  const valid = Number.isInteger(count) && count >= 1 && count <= MAX_COUNT;

  const submit = () => {
    if (valid && !disabled) onSubmit(count);
  };

  return (
    <div className="custom-count">
      <input
        type="number"
        min="1"
        max={MAX_COUNT}
        placeholder={`1 - ${MAX_COUNT}`}
        aria-label="Number of companies"
        value={value}
        disabled={disabled}
        onChange={(event) => setValue(event.target.value)}
        onKeyDown={(event) => event.key === "Enter" && submit()}
      />
      <button type="button" disabled={disabled || !valid} onClick={submit}>
        Search
      </button>
    </div>
  );
}

function ResearchResults({ data, tamil }) {
  const [showAnalysis, setShowAnalysis] = useState(true);

  const companies = data?.companies || [];
  const analysis = data?.analysis || "";

  const hasValidAnalysis =
    analysis.trim() !== "" &&
    analysis.trim().toLowerCase() !==
      "workflow could not complete successfully.";

  return (
    <div className="research-results">
      <div className="result-heading">
        <div>
          <span className="result-eyebrow">RESEARCH REPORT</span>
          <h2>Company research results</h2>
        </div>

        <span
          className={`result-status ${
            data?.status === "complete" ? "complete" : "partial"
          }`}
        >
          {data?.status || "Finished"}
        </span>
      </div>

      <div className="result-stats">
        <div className="stat-card">
          <span>Requested</span>
          <strong>{data?.requested_count ?? 0}</strong>
        </div>

        <div className="stat-card">
          <span>Found</span>
          <strong>{data?.companies_found ?? companies.length}</strong>
        </div>

        <div className="stat-card">
          <span>Research status</span>
          <strong className="stat-status">
            {data?.company_research_status || data?.status || "Unknown"}
          </strong>
        </div>
      </div>

      {data?.status !== "complete" && (
        <div className="partial-notice">
          <span>!</span>
          <div>
            {tamil
              ? `😊 ${companies.length} verified companies kedachudhu. Verify panna mudiyadha companies-a serkala.`
              : `😊 Found ${companies.length} verified companies. Companies that couldn't be verified were left out.`}
          </div>
        </div>
      )}

      <div className="companies-title">
        <h3>
          <Building2 size={17} />
          Companies found ({companies.length})
        </h3>
      </div>

      {companies.length === 0 ? (
        <div className="no-results">
          No company results were returned.
        </div>
      ) : (
        <div className="company-list">
          {companies.map((item, index) => {
            const company = item.company || {};

            const offices =
              company.requested_location_offices?.length > 0
                ? company.requested_location_offices
                : company.office_locations || [];

            const aiServices = company.ai_services || [];

            return (
              <article
                className="company-card"
                key={`${company.company_name || "company"}-${index}`}
              >
                <div className="company-card-top">
                  <div className="company-number">
                    {String(index + 1).padStart(2, "0")}
                  </div>

                  <div className="company-title">
                    <h3>
                      {company.company_name || "Unknown company"}
                    </h3>
                    <span>
                      {company.industry || "Industry not specified"}
                    </span>
                  </div>

                  <span className="verified-label">
                    {company.verification_status === "official"
                      ? "Official"
                      : "Research"}
                  </span>
                </div>

                {company.description && (
                  <p className="company-description">
                    {company.description}
                  </p>
                )}

                {aiServices.length > 0 && (
                  <div className="company-tags">
                    {aiServices.map((service, serviceIndex) => (
                      <span key={serviceIndex}>{service}</span>
                    ))}
                  </div>
                )}

                <div className="company-details">
                  <div>
                    <MapPin size={15} />
                    <span>
                      {offices.length > 0
                        ? offices.join(" · ")
                        : company.location || "Location not available"}
                    </span>
                  </div>

                  {company.website && (
                    <div>
                      <Globe size={15} />
                      <a
                        href={company.website}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {company.website}
                      </a>
                    </div>
                  )}
                </div>

                <div className="verification-line">
                  <span
                    className={
                      company.location_verification_status === "verified"
                        ? "verified-dot"
                        : "unverified-dot"
                    }
                  />

                  Location verification:{" "}
                  {company.location_verification_status || "Not specified"}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {companies.length > 0 && (
        <div className="response-actions">
          <CopyButton text={reportText(data)} />
          <button
            type="button"
            className="action-button"
            onClick={() => downloadReportPdf(data)}
          >
            <Download size={14} />
            Download PDF
          </button>
        </div>
      )}

      <p className="follow-up">
        {companies.length === 0
          ? tamil
            ? "💬 Vera city illa vera category try pannalama?"
            : "💬 Would you like to try another city or category?"
          : tamil
            ? "💬 Indha companies-a compare pannava, illa vera city-la thedava?"
            : "💬 Would you like me to compare these companies, or search another city?"}
      </p>

      {hasValidAnalysis && (
        <div className="analysis-card">
          <button
            className="analysis-toggle"
            onClick={() => setShowAnalysis(!showAnalysis)}
          >
            <span>
              <Sparkles size={17} />
              Business Analyst Report
            </span>

            <span>{showAnalysis ? "−" : "+"}</span>
          </button>

          {showAnalysis && (
            <div className="analysis-content">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>{analysis}</ReactMarkdown>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default App;
