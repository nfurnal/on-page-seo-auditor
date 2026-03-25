const authorityLabels = {
  1: "New entrant",
  2: "Emerging",
  3: "Established",
  4: "Recognized",
  5: "Category leader"
};

const defaultPlatforms = ["ChatGPT", "Google AI Overviews", "Perplexity", "Gemini"];

const state = {
  workspaces: JSON.parse(localStorage.getItem("aeoTrackerWorkspaces") || "[]"),
  pageAudits: JSON.parse(localStorage.getItem("aeoTrackerPageAudits") || "[]"),
  settings: JSON.parse(
    localStorage.getItem("aeoTrackerSettings") ||
      JSON.stringify({ model: "gpt-5.4-mini", aiMode: "action-plan" })
  ),
  currentWorkspace: null,
  latestAiPlan: null,
  latestPageAudit: null
};

const elements = {
  form: document.getElementById("trackerForm"),
  brand: document.getElementById("brandInput"),
  domain: document.getElementById("domainInput"),
  goal: document.getElementById("goalInput"),
  competitors: document.getElementById("competitorsInput"),
  keywords: document.getElementById("keywordsInput"),
  market: document.getElementById("marketSelect"),
  authority: document.getElementById("authorityRange"),
  authorityValue: document.getElementById("authorityValue"),
  cadence: document.getElementById("cadenceSelect"),
  notes: document.getElementById("notesInput"),
  trackerStatus: document.getElementById("trackerStatus"),
  summaryBoard: document.getElementById("summaryBoard"),
  platformBoard: document.getElementById("platformBoard"),
  keywordBoard: document.getElementById("keywordBoard"),
  competitorBoard: document.getElementById("competitorBoard"),
  captureBoard: document.getElementById("captureBoard"),
  citationBoard: document.getElementById("citationBoard"),
  recommendationBoard: document.getElementById("recommendationBoard"),
  workspaceBoard: document.getElementById("workspaceBoard"),
  visibilityScore: document.getElementById("visibilityScore"),
  mentionShare: document.getElementById("mentionShare"),
  citationShare: document.getElementById("citationShare"),
  trackedKeywordsCount: document.getElementById("trackedKeywordsCount"),
  fetchSnapshotButton: document.getElementById("fetchSnapshotButton"),
  saveWorkspaceButton: document.getElementById("saveWorkspaceButton"),
  exportMarkdownButton: document.getElementById("exportMarkdownButton"),
  pageAuditForm: document.getElementById("pageAuditForm"),
  pageAuditUrl: document.getElementById("pageAuditUrlInput"),
  pageAuditKeyword: document.getElementById("pageAuditKeywordInput"),
  pageAuditStatus: document.getElementById("pageAuditStatus"),
  pageAuditSummaryBoard: document.getElementById("pageAuditSummaryBoard"),
  pageAuditRecommendationBoard: document.getElementById("pageAuditRecommendationBoard"),
  pageAuditHeadingTreeBoard: document.getElementById("pageAuditHeadingTreeBoard"),
  capturePlatform: document.getElementById("capturePlatformSelect"),
  captureKeyword: document.getElementById("captureKeywordInput"),
  captureDate: document.getElementById("captureDateInput"),
  captureAnswer: document.getElementById("captureAnswerInput"),
  captureSources: document.getElementById("captureSourcesInput"),
  addCaptureButton: document.getElementById("addCaptureButton"),
  captureStatus: document.getElementById("captureStatus"),
  apiKeyInput: document.getElementById("apiKeyInput"),
  modelSelect: document.getElementById("modelSelect"),
  aiModeSelect: document.getElementById("aiModeSelect"),
  aiStatus: document.getElementById("aiStatus"),
  saveSettingsButton: document.getElementById("saveSettingsButton"),
  generateAiButton: document.getElementById("generateAiButton")
};

const aiResponseSchema = {
  name: "aeo_action_plan",
  strict: true,
  schema: {
    type: "object",
    additionalProperties: false,
    properties: {
      executive_summary: { type: "string" },
      visibility_diagnosis: { type: "string" },
      quick_wins: {
        type: "array",
        items: { type: "string" }
      },
      content_moves: {
        type: "array",
        items: { type: "string" }
      },
      authority_signals: {
        type: "array",
        items: { type: "string" }
      },
      measurement_plan: {
        type: "array",
        items: { type: "string" }
      }
    },
    required: [
      "executive_summary",
      "visibility_diagnosis",
      "quick_wins",
      "content_moves",
      "authority_signals",
      "measurement_plan"
    ]
  }
};

function saveState() {
  localStorage.setItem("aeoTrackerWorkspaces", JSON.stringify(state.workspaces.slice(0, 24)));
  localStorage.setItem("aeoTrackerPageAudits", JSON.stringify(state.pageAudits.slice(0, 12)));
  localStorage.setItem("aeoTrackerSettings", JSON.stringify(state.settings));
}

function hasElement(element) {
  return Boolean(element);
}

function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (char) => {
    const map = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    };
    return map[char];
  });
}

function normalizeLines(text) {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

function slugify(text) {
  return String(text)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function hashString(text) {
  let hash = 0;
  for (let index = 0; index < text.length; index += 1) {
    hash = (hash * 31 + text.charCodeAt(index)) >>> 0;
  }
  return hash;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function percent(value) {
  return `${Math.round(value)}%`;
}

function upsertPageAudit(audit) {
  const index = state.pageAudits.findIndex((item) => item.id === audit.id);
  if (index >= 0) {
    state.pageAudits[index] = audit;
  } else {
    state.pageAudits.unshift(audit);
  }

  state.pageAudits = state.pageAudits.slice(0, 12);
  state.latestPageAudit = audit;
  saveState();
}

function detectMention(text, term) {
  if (!text || !term) return false;
  return text.toLowerCase().includes(term.toLowerCase());
}

function getSelectedPlatforms() {
  const checked = Array.from(document.querySelectorAll('input[name="platform"]:checked')).map(
    (input) => input.value
  );
  return checked.length ? checked : [...defaultPlatforms];
}

function setAuthorityLabel() {
  if (!hasElement(elements.authorityValue) || !hasElement(elements.authority)) return;
  elements.authorityValue.textContent = authorityLabels[elements.authority.value];
}

function collectPayload() {
  return {
    id: state.currentWorkspace?.id || `workspace-${Date.now()}`,
    brand: elements.brand.value.trim(),
    domain: elements.domain.value.trim().replace(/^https?:\/\//, "").replace(/\/.*$/, ""),
    goal: elements.goal.value.trim(),
    competitors: normalizeLines(elements.competitors.value),
    keywords: normalizeLines(elements.keywords.value),
    market: elements.market.value,
    authority: Number(elements.authority.value),
    cadence: elements.cadence.value,
    notes: elements.notes.value.trim(),
    platforms: getSelectedPlatforms(),
    captures: state.currentWorkspace?.captures || [],
    snapshots: state.currentWorkspace?.snapshots || [],
    aiPlan: state.currentWorkspace?.aiPlan || null,
    updatedAt: new Date().toISOString()
  };
}

function getVisibilityLabel(score) {
  if (score >= 70) return { text: "Strong", tone: "good" };
  if (score >= 45) return { text: "Building", tone: "" };
  return { text: "At risk", tone: "risk" };
}

function scoreKeywordPlatform(keyword, platform, brand, domain, competitors, authority) {
  const seed = hashString(`${keyword}|${platform}|${brand}|${domain}`);
  const keywordLengthBoost = clamp(keyword.split(/\s+/).filter(Boolean).length * 3, 6, 18);
  const authorityBoost = authority * 6;
  const platformBias = {
    ChatGPT: 1,
    "Google AI Overviews": -2,
    Perplexity: 4,
    Gemini: 0
  }[platform] || 0;

  const brandScore = clamp(28 + (seed % 36) + keywordLengthBoost + authorityBoost + platformBias, 16, 94);
  const mentioned = brandScore >= 52;
  const cited = Boolean(domain) && brandScore >= 63;
  const competitorScores = competitors.map((name) => {
    const competitorSeed = hashString(`${keyword}|${platform}|${name}`);
    return {
      name,
      score: clamp(24 + (competitorSeed % 42) + platformBias + 8, 18, 96)
    };
  });

  competitorScores.sort((left, right) => right.score - left.score);

  return {
    keyword,
    platform,
    brandScore,
    mentioned,
    cited,
    topCompetitor: competitorScores[0] || null,
    competitorScores
  };
}

function analyzeCaptures(captures, brand, domain, competitors) {
  return captures.map((capture) => {
    const answer = capture.answer || "";
    const sources = capture.sources || [];
    const brandMentioned = detectMention(answer, brand) || detectMention(sources.join(" "), brand);
    const cited = domain ? detectMention(sources.join(" "), domain) : false;
    const competitorMentions = competitors.filter(
      (competitor) => detectMention(answer, competitor) || detectMention(sources.join(" "), competitor)
    );

    return {
      ...capture,
      brandMentioned,
      cited,
      competitorMentions
    };
  });
}

function buildWorkspace(payload) {
  const captureInsights = analyzeCaptures(payload.captures, payload.brand, payload.domain, payload.competitors);

  const keywordRows = payload.keywords.flatMap((keyword) =>
    payload.platforms.map((platform) => {
      const baseRow = scoreKeywordPlatform(
        keyword,
        platform,
        payload.brand,
        payload.domain,
        payload.competitors,
        payload.authority
      );
      const matchingCaptures = captureInsights.filter(
        (capture) =>
          capture.platform === platform &&
          capture.keyword.trim().toLowerCase() === keyword.trim().toLowerCase()
      );

      if (!matchingCaptures.length) {
        return { ...baseRow, source: "modeled" };
      }

      const capturedMention = matchingCaptures.some((capture) => capture.brandMentioned);
      const capturedCitation = matchingCaptures.some((capture) => capture.cited);
      const adjustedScore = clamp(baseRow.brandScore + (capturedMention ? 18 : -12) + (capturedCitation ? 10 : 0), 8, 99);

      return {
        ...baseRow,
        brandScore: adjustedScore,
        mentioned: capturedMention || baseRow.mentioned,
        cited: capturedCitation || baseRow.cited,
        source: "captured"
      };
    })
  );

  const totalRows = keywordRows.length || 1;
  const mentionedRows = keywordRows.filter((row) => row.mentioned).length;
  const citedRows = keywordRows.filter((row) => row.cited).length;
  const visibilityScore = keywordRows.reduce((sum, row) => sum + row.brandScore, 0) / totalRows;
  const mentionShare = (mentionedRows / totalRows) * 100;
  const citationShare = (citedRows / totalRows) * 100;

  const platformSummary = payload.platforms.map((platform) => {
    const rows = keywordRows.filter((row) => row.platform === platform);
    const avgScore = rows.reduce((sum, row) => sum + row.brandScore, 0) / (rows.length || 1);
    const mentions = rows.filter((row) => row.mentioned).length;
    const citations = rows.filter((row) => row.cited).length;
    return {
      platform,
      avgScore,
      mentions,
      citations,
      total: rows.length
    };
  });

  const brandPresence = {
    name: payload.brand,
    mentionCount: mentionedRows,
    citationCount: citedRows,
    averageScore: visibilityScore
  };

  const competitorSummary = [brandPresence].concat(
    payload.competitors.map((competitor) => {
      const allScores = payload.keywords.flatMap((keyword) =>
        payload.platforms.map((platform) => {
          const seed = hashString(`${keyword}|${platform}|${competitor}`);
          return clamp(24 + (seed % 45) + payload.authority * 2, 16, 96);
        })
      );

      const averageScore = allScores.reduce((sum, score) => sum + score, 0) / (allScores.length || 1);
      const mentionCount = allScores.filter((score) => score >= 55).length;
      const citationCount = payload.domain ? allScores.filter((score) => score >= 67).length : 0;

      return {
        name: competitor,
        mentionCount,
        citationCount,
        averageScore
      };
    })
  ).sort((left, right) => right.averageScore - left.averageScore);

  const snapshots = payload.snapshots || [];
  const snapshotDomains = snapshots.flatMap((snapshot) =>
    (snapshot.results || []).map((result) => {
      try {
        return new URL(result.url).hostname.replace(/^www\./, "");
      } catch (error) {
        return "";
      }
    })
  );

  const domainCounts = snapshotDomains.reduce((accumulator, domain) => {
    if (!domain) return accumulator;
    accumulator[domain] = (accumulator[domain] || 0) + 1;
    return accumulator;
  }, {});

  const citationOpportunities = Object.entries(domainCounts)
    .sort((left, right) => right[1] - left[1])
    .slice(0, 8)
    .map(([domain, count]) => ({
      domain,
      count,
      note: payload.domain && domain.includes(payload.domain)
        ? "Your domain is already appearing in the web snapshot."
        : "This domain appears repeatedly around tracked prompts and may influence citations."
    }));

  const recommendations = generateRecommendations({
    payload,
    visibilityScore,
    mentionShare,
    citationShare,
    platformSummary,
    competitorSummary,
    keywordRows,
    captureInsights,
    citationOpportunities
  });

  return {
    ...payload,
    captures: captureInsights,
    keywordRows,
    platformSummary,
    competitorSummary,
    metrics: {
      visibilityScore,
      mentionShare,
      citationShare
    },
    citationOpportunities,
    recommendations
  };
}

function generateRecommendations(input) {
  const {
    payload,
    visibilityScore,
    mentionShare,
    citationShare,
    platformSummary,
    competitorSummary,
    keywordRows,
    captureInsights,
    citationOpportunities
  } = input;

  const recommendations = [];
  const weakestPlatform = [...platformSummary].sort((left, right) => left.avgScore - right.avgScore)[0];
  const strongestCompetitor = competitorSummary.find((entry) => entry.name !== payload.brand);
  const uncitedKeywords = keywordRows.filter((row) => !row.cited).slice(0, 4);
  const missingCaptures = payload.keywords.filter(
    (keyword) =>
      !captureInsights.some((capture) => capture.keyword.trim().toLowerCase() === keyword.trim().toLowerCase())
  );

  recommendations.push({
    title: "Tighten sourceability",
    bullets: [
      citationShare < 35
        ? "Create source-friendly pages with definitions, benchmarks, FAQ blocks, and original proof points so answer engines have something easy to cite."
        : "Double down on the pages already earning citations and expand them into stronger source hubs.",
      uncitedKeywords.length
        ? `Start with these uncovered prompts: ${uncitedKeywords.map((row) => row.keyword).join(", ")}.`
        : "Most tracked prompts already show some citation momentum."
    ]
  });

  recommendations.push({
    title: "Platform-specific fixes",
    bullets: [
      weakestPlatform
        ? `${weakestPlatform.platform} is your weakest platform right now at ${percent(weakestPlatform.avgScore)} visibility. Build assets that answer the exact prompt phrasing used there.`
        : "Track more platforms to find where visibility is weakest.",
      mentionShare < 50
        ? "Rework page intros and comparison copy so your brand is easier to mention explicitly in answer summaries."
        : "Protect mention share by keeping differentiators consistent across key landing and educational pages."
    ]
  });

  recommendations.push({
    title: "Authority signals",
    bullets: [
      strongestCompetitor
        ? `${strongestCompetitor.name} appears to lead the answer set. Audit why they are being surfaced more often and close the credibility gap with reviews, expert quotes, or original data.`
        : "Add competitor tracking to quantify who is currently taking answer-engine share.",
      citationOpportunities.length
        ? `Pursue relationships or placements with domains like ${citationOpportunities
            .slice(0, 3)
            .map((item) => item.domain)
            .join(", ")} because they recur around your prompt set.`
        : "Fetch a web snapshot so we can see which domains keep appearing around your topics."
    ]
  });

  recommendations.push({
    title: "Measurement plan",
    bullets: [
      `Monitor ${payload.keywords.length} prompts on a ${payload.cadence} cadence and save at least one real capture per platform each cycle.`,
      missingCaptures.length
        ? `Collect real answers for: ${missingCaptures.slice(0, 4).join(", ")}.`
        : "You have at least one capture for every tracked prompt. Keep layering more examples over time."
    ]
  });

  if (visibilityScore < 45) {
    recommendations.unshift({
      title: "Urgent visibility gap",
      bullets: [
        "Your brand is not yet strong enough to appear reliably in AI answers for this prompt set.",
        "Prioritize high-trust evergreen assets before broad expansion: definitions, comparison pages, customer proof, and citation-ready stats."
      ]
    });
  }

  return recommendations;
}

function renderScoreboard(workspace) {
  if (
    !hasElement(elements.visibilityScore) ||
    !hasElement(elements.mentionShare) ||
    !hasElement(elements.citationShare) ||
    !hasElement(elements.trackedKeywordsCount)
  ) {
    return;
  }

  if (state.latestPageAudit) {
    const audit = state.latestPageAudit;
    const keywordSignals = [audit.keywordInTitle, audit.keywordInDescription, audit.keywordInH1].filter(Boolean).length;
    const keywordMatch = audit.targetKeyword ? Math.round((keywordSignals / 3) * 100) : 0;
    const contentDepth = Math.min(100, Math.round((audit.wordCount / 800) * 100));

    elements.visibilityScore.textContent = percent(audit.score);
    elements.mentionShare.textContent = percent(keywordMatch);
    elements.citationShare.textContent = percent(contentDepth);
    elements.trackedKeywordsCount.textContent = String(state.pageAudits.length || 0);
    return;
  }

  const metrics = workspace?.metrics || { visibilityScore: 0, mentionShare: 0, citationShare: 0 };
  elements.visibilityScore.textContent = percent(metrics.visibilityScore);
  elements.mentionShare.textContent = percent(metrics.mentionShare);
  elements.citationShare.textContent = percent(metrics.citationShare);
  elements.trackedKeywordsCount.textContent = String(workspace?.keywords.length || 0);
}

function renderSummary(workspace) {
  if (!hasElement(elements.summaryBoard)) return;
  if (!workspace) {
    elements.summaryBoard.className = "summary-grid empty-state";
    elements.summaryBoard.textContent = "Run the tracker to generate an AEO summary.";
    return;
  }

  const visibilityLabel = getVisibilityLabel(workspace.metrics.visibilityScore);
  const topCompetitor = workspace.competitorSummary.find((entry) => entry.name !== workspace.brand);
  const capturedCount = workspace.captures.length;

  elements.summaryBoard.className = "summary-grid";
  elements.summaryBoard.innerHTML = `
    <article class="stat-card">
      <span class="metric-label">Current status</span>
      <strong class="metric-value">${percent(workspace.metrics.visibilityScore)}</strong>
      <p class="metric-note">Brand visibility is currently <span class="score-chip ${visibilityLabel.tone}">${visibilityLabel.text}</span> across the tracked prompt set.</p>
    </article>
    <article class="stat-card">
      <span class="metric-label">Coverage</span>
      <strong class="metric-value">${workspace.platforms.length}</strong>
      <p class="metric-note">Tracking ${workspace.platforms.join(", ")} in ${escapeHtml(workspace.market)}.</p>
    </article>
    <article class="stat-card">
      <span class="metric-label">Competitive leader</span>
      <strong class="metric-value">${escapeHtml(topCompetitor?.name || workspace.brand)}</strong>
      <p class="metric-note">${
        topCompetitor
          ? `${escapeHtml(topCompetitor.name)} currently leads the estimated answer-set share.`
          : "Add competitors to benchmark answer-engine presence."
      }</p>
    </article>
    <article class="stat-card">
      <span class="metric-label">Captured answers</span>
      <strong class="metric-value">${capturedCount}</strong>
      <p class="metric-note">${
        capturedCount
          ? "Real answer captures are being folded into the tracker score."
          : "No real answer captures yet, so this baseline is mostly modeled."
      }</p>
    </article>
  `;
}

function renderPlatformBoard(workspace) {
  if (!hasElement(elements.platformBoard)) return;
  if (!workspace) {
    elements.platformBoard.className = "card-grid empty-state";
    elements.platformBoard.textContent = "Platform visibility will appear here.";
    return;
  }

  elements.platformBoard.className = "card-grid";
  elements.platformBoard.innerHTML = workspace.platformSummary
    .map((platform) => {
      const label = getVisibilityLabel(platform.avgScore);
      return `
        <article class="platform-card">
          <p class="platform-meta">${escapeHtml(platform.platform)}</p>
          <h3>${percent(platform.avgScore)}</h3>
          <span class="score-chip ${label.tone}">${label.text}</span>
          <ul>
            <li>${platform.mentions}/${platform.total} prompt-platform combinations mention the brand.</li>
            <li>${platform.citations}/${platform.total} combinations cite the brand domain.</li>
          </ul>
        </article>
      `;
    })
    .join("");
}

function renderKeywordBoard(workspace) {
  if (!hasElement(elements.keywordBoard)) return;
  if (!workspace) {
    elements.keywordBoard.className = "card-grid empty-state";
    elements.keywordBoard.textContent = "Tracked prompt rows will appear here.";
    return;
  }

  elements.keywordBoard.className = "card-grid";
  elements.keywordBoard.innerHTML = workspace.keywordRows
    .map((row) => {
      const label = getVisibilityLabel(row.brandScore);
      return `
        <article class="keyword-card">
          <p class="platform-meta">${escapeHtml(row.platform)}</p>
          <h3>${escapeHtml(row.keyword)}</h3>
          <span class="score-chip ${label.tone}">${percent(row.brandScore)}</span>
          <p class="keyword-meta">
            Mentioned: ${row.mentioned ? "Yes" : "No"}<br />
            Cited: ${row.cited ? "Yes" : "No"}<br />
            Evidence: ${escapeHtml(row.source)}
          </p>
          <p class="card-copy">${
            row.topCompetitor
              ? `Top competitor signal: ${escapeHtml(row.topCompetitor.name)} at ${percent(row.topCompetitor.score)}.`
              : "No competitors configured for this workspace."
          }</p>
        </article>
      `;
    })
    .join("");
}

function renderCompetitorBoard(workspace) {
  if (!hasElement(elements.competitorBoard)) return;
  if (!workspace) {
    elements.competitorBoard.className = "card-grid empty-state";
    elements.competitorBoard.textContent = "Competitor benchmarking will appear here.";
    return;
  }

  elements.competitorBoard.className = "card-grid";
  elements.competitorBoard.innerHTML = workspace.competitorSummary
    .map((entry, index) => `
      <article class="competitor-card">
        <p class="platform-meta">${index === 0 ? "Current leader" : "Competitive set"}</p>
        <h3>${escapeHtml(entry.name)}</h3>
        <span class="score-chip ${entry.name === workspace.brand ? "good" : ""}">${percent(entry.averageScore)}</span>
        <ul>
          <li>Mentions: ${entry.mentionCount}</li>
          <li>Citations: ${entry.citationCount}</li>
        </ul>
      </article>
    `)
    .join("");
}

function renderCaptures(workspace) {
  if (!hasElement(elements.captureBoard)) return;
  if (!workspace || !workspace.captures.length) {
    elements.captureBoard.className = "outline-board empty-state";
    elements.captureBoard.textContent = "Saved captures will appear here.";
    return;
  }

  elements.captureBoard.className = "outline-board";
  elements.captureBoard.innerHTML = workspace.captures
    .slice()
    .reverse()
    .map((capture) => `
      <article class="capture-card">
        <p class="platform-meta">${escapeHtml(capture.platform)}</p>
        <h3>${escapeHtml(capture.keyword)}</h3>
        <p class="capture-meta">
          ${escapeHtml(capture.date || "No date set")} • Mentioned: ${capture.brandMentioned ? "Yes" : "No"} • Cited: ${
            capture.cited ? "Yes" : "No"
          }
        </p>
        <p class="card-copy">${escapeHtml(capture.answer)}</p>
        <ul class="source-list">${capture.sources.map((source) => `<li>${escapeHtml(source)}</li>`).join("")}</ul>
      </article>
    `)
    .join("");
}

function renderCitationBoard(workspace) {
  if (!hasElement(elements.citationBoard)) return;
  if (!workspace || !workspace.citationOpportunities.length) {
    elements.citationBoard.className = "outline-board empty-state";
    elements.citationBoard.textContent = "Fetch a web snapshot to populate citation opportunities.";
    return;
  }

  elements.citationBoard.className = "outline-board";
  elements.citationBoard.innerHTML = workspace.citationOpportunities
    .map((item) => `
      <article class="opportunity-card">
        <h3>${escapeHtml(item.domain)}</h3>
        <p class="card-copy">Appears ${item.count} time${item.count === 1 ? "" : "s"} in the current snapshot set.</p>
        <p class="card-copy">${escapeHtml(item.note)}</p>
      </article>
    `)
    .join("");
}

function renderRecommendations(workspace) {
  if (!hasElement(elements.recommendationBoard)) return;
  if (!workspace) {
    elements.recommendationBoard.className = "outline-board empty-state";
    elements.recommendationBoard.textContent = "Recommendations will appear after a tracker run.";
    return;
  }

  const aiPlan = workspace.aiPlan || state.latestAiPlan;

  elements.recommendationBoard.className = "outline-board";
  elements.recommendationBoard.innerHTML = workspace.recommendations
    .map((item) => `
      <article class="recommendation-card">
        <h3>${escapeHtml(item.title)}</h3>
        <ul>${item.bullets.map((bullet) => `<li>${escapeHtml(bullet)}</li>`).join("")}</ul>
      </article>
    `)
    .concat(
      aiPlan
        ? [
            `
              <article class="recommendation-card">
                <h3>AI Executive Summary</h3>
                <p class="card-copy">${escapeHtml(aiPlan.executive_summary)}</p>
                <p class="card-copy">${escapeHtml(aiPlan.visibility_diagnosis)}</p>
                <ul>${aiPlan.quick_wins.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>
              </article>
            `
          ]
        : []
    )
    .join("");
}

function renderPageAudit(audit) {
  if (!audit) {
    elements.pageAuditSummaryBoard.className = "summary-grid empty-state";
    elements.pageAuditSummaryBoard.textContent = "Page audit details will appear here.";
    elements.pageAuditRecommendationBoard.className = "outline-board empty-state";
    elements.pageAuditRecommendationBoard.textContent = "Audit recommendations will appear here.";
    if (hasElement(elements.pageAuditHeadingTreeBoard)) {
      elements.pageAuditHeadingTreeBoard.className = "outline-board empty-state";
      elements.pageAuditHeadingTreeBoard.textContent = "Heading structure will appear here after an audit.";
    }
    renderScoreboard(state.currentWorkspace);
    return;
  }

  const titleLabel = getVisibilityLabel(audit.score);
  const keywordLabel = audit.targetKeyword
    ? audit.keywordInTitle || audit.keywordInH1 || audit.keywordInDescription
      ? "Present"
      : "Missing"
    : "Not set";
  const altCoverage = audit.imageCount ? percent(audit.imagesWithAlt / audit.imageCount * 100) : "No images";

  elements.pageAuditSummaryBoard.className = "summary-grid";
  elements.pageAuditSummaryBoard.innerHTML = `
    <article class="stat-card">
      <span class="metric-label">On-page score</span>
      <strong class="metric-value">${percent(audit.score)}</strong>
      <p class="metric-note">Audit status: <span class="score-chip ${titleLabel.tone}">${titleLabel.text}</span></p>
    </article>
    <article class="stat-card">
      <span class="metric-label">Title tag</span>
      <strong class="metric-value">${audit.title ? `${audit.titleLength} chars` : "Missing"}</strong>
      <p class="metric-note">${escapeHtml(audit.title || "No title tag found on the page.")}</p>
    </article>
    <article class="stat-card">
      <span class="metric-label">Meta description</span>
      <strong class="metric-value">${audit.metaDescription ? `${audit.metaDescriptionLength} chars` : "Missing"}</strong>
      <p class="metric-note">${escapeHtml(audit.metaDescription || "No meta description found on the page.")}</p>
    </article>
    <article class="stat-card">
      <span class="metric-label">Content depth</span>
      <strong class="metric-value">${audit.wordCount} words</strong>
      <p class="metric-note">${audit.h1Count} H1 • ${audit.h2Count} H2s • Keyword coverage: ${keywordLabel}</p>
    </article>
    <article class="stat-card">
      <span class="metric-label">Indexability</span>
      <strong class="metric-value">${audit.noindex ? "Noindex" : "Indexable"}</strong>
      <p class="metric-note">Canonical: ${escapeHtml(audit.canonical || "Not found")}</p>
    </article>
    <article class="stat-card">
      <span class="metric-label">Images and links</span>
      <strong class="metric-value">${audit.imageCount} images</strong>
      <p class="metric-note">Alt coverage: ${altCoverage} • Internal links: ${audit.internalLinkCount} • External links: ${audit.externalLinkCount}</p>
    </article>
  `;

  elements.pageAuditRecommendationBoard.className = "outline-board";
  elements.pageAuditRecommendationBoard.innerHTML = audit.recommendations
    .map((item) => `
      <article class="audit-insight-card">
        <p class="platform-meta">${escapeHtml(item.category)}</p>
        <h3>${escapeHtml(item.title)}</h3>
        <p class="card-copy">${escapeHtml(item.detail)}</p>
      </article>
    `)
    .concat([
      `
        <article class="audit-insight-card">
          <p class="platform-meta">Page audited</p>
          <h3 class="audit-url">${escapeHtml(audit.finalUrl)}</h3>
          <ul>
            <li>Language: ${escapeHtml(audit.lang || "Not declared")}</li>
            <li>Open Graph metadata: ${audit.hasOpenGraph ? "Present" : "Missing"}</li>
            <li>Structured data: ${audit.hasStructuredData ? "Present" : "Not detected"}</li>
          </ul>
        </article>
      `
    ])
    .join("");

  if (hasElement(elements.pageAuditHeadingTreeBoard)) {
    const headingTree = Array.isArray(audit.headingTree) ? audit.headingTree : [];
    elements.pageAuditHeadingTreeBoard.className = headingTree.length ? "outline-board heading-tree-board" : "outline-board empty-state";
    elements.pageAuditHeadingTreeBoard.innerHTML = headingTree.length
      ? headingTree
          .map((item) => `
            <article class="heading-tree-item" style="--depth:${Math.max(0, item.level - 1)}">
              <span class="heading-tree-rail" aria-hidden="true"></span>
              <span class="heading-level heading-level-${item.level}">H${item.level}</span>
              <p>${escapeHtml(item.text)}</p>
            </article>
          `)
          .join("")
      : "No headings were detected on the page.";
  }

  renderScoreboard(state.currentWorkspace);
}

function renderWorkspaces() {
  if (!hasElement(elements.workspaceBoard)) return;
  if (!state.workspaces.length) {
    elements.workspaceBoard.className = "projects-board empty-state";
    elements.workspaceBoard.textContent = "No saved workspaces yet.";
    return;
  }

  elements.workspaceBoard.className = "projects-board";
  elements.workspaceBoard.innerHTML = state.workspaces
    .map(
      (workspace, index) => `
        <article class="workspace-card">
          <h3>${escapeHtml(workspace.brand)}</h3>
          <p class="workspace-meta">${workspace.market} • ${workspace.keywords.length} prompts • ${workspace.platforms.length} platforms</p>
          <ul>
            <li>Visibility: ${percent(workspace.metrics.visibilityScore)}</li>
            <li>Mention share: ${percent(workspace.metrics.mentionShare)}</li>
            <li>Citation share: ${percent(workspace.metrics.citationShare)}</li>
          </ul>
          <button class="ghost-button" type="button" data-workspace-index="${index}">Open workspace</button>
        </article>
      `
    )
    .join("");

  elements.workspaceBoard.querySelectorAll("button").forEach((button) => {
    button.addEventListener("click", () => {
      const workspace = state.workspaces[Number(button.dataset.workspaceIndex)];
      hydrateForm(workspace);
      state.currentWorkspace = workspace;
      renderWorkspace(workspace);
      elements.trackerStatus.textContent = `Opened saved workspace for ${workspace.brand}.`;
    });
  });
}

function renderWorkspace(workspace) {
  renderScoreboard(workspace);
  renderSummary(workspace);
  renderPlatformBoard(workspace);
  renderKeywordBoard(workspace);
  renderCompetitorBoard(workspace);
  renderCaptures(workspace);
  renderCitationBoard(workspace);
  renderRecommendations(workspace);
}

function hydrateForm(workspace) {
  if (!hasElement(elements.brand)) return;
  elements.brand.value = workspace.brand || "";
  elements.domain.value = workspace.domain || "";
  elements.goal.value = workspace.goal || "";
  elements.competitors.value = (workspace.competitors || []).join("\n");
  elements.keywords.value = (workspace.keywords || []).join("\n");
  elements.market.value = workspace.market || "United States";
  elements.authority.value = String(workspace.authority || 3);
  elements.cadence.value = workspace.cadence || "weekly";
  elements.notes.value = workspace.notes || "";
  setAuthorityLabel();

  const selectedPlatforms = new Set(workspace.platforms || defaultPlatforms);
  document.querySelectorAll('input[name="platform"]').forEach((input) => {
    input.checked = selectedPlatforms.has(input.value);
  });
}

function upsertWorkspace(workspace) {
  const index = state.workspaces.findIndex((item) => item.id === workspace.id);
  if (index >= 0) {
    state.workspaces[index] = workspace;
  } else {
    state.workspaces.unshift(workspace);
  }
  state.workspaces = state.workspaces.slice(0, 24);
  saveState();
  renderWorkspaces();
}

function buildMarkdownReport(workspace) {
  return [
    `# ${workspace.brand} AEO Tracker Report`,
    "",
    `- Domain: ${workspace.domain || "Not set"}`,
    `- Market: ${workspace.market}`,
    `- Goal: ${workspace.goal || "Not set"}`,
    `- Platforms: ${workspace.platforms.join(", ")}`,
    `- Tracked prompts: ${workspace.keywords.length}`,
    `- Visibility score: ${percent(workspace.metrics.visibilityScore)}`,
    `- Mention share: ${percent(workspace.metrics.mentionShare)}`,
    `- Citation share: ${percent(workspace.metrics.citationShare)}`,
    "",
    "## Tracked prompts",
    ...workspace.keywords.map((keyword) => `- ${keyword}`),
    "",
    "## Platform summary",
    ...workspace.platformSummary.map(
      (platform) =>
        `- ${platform.platform}: visibility ${percent(platform.avgScore)}, mentions ${platform.mentions}/${platform.total}, citations ${platform.citations}/${platform.total}`
    ),
    "",
    "## Competitor pulse",
    ...workspace.competitorSummary.map(
      (entry) =>
        `- ${entry.name}: visibility ${percent(entry.averageScore)}, mentions ${entry.mentionCount}, citations ${entry.citationCount}`
    ),
    "",
    "## Recommendations",
    ...workspace.recommendations.flatMap((item) => [`### ${item.title}`, ...item.bullets.map((bullet) => `- ${bullet}`), ""]),
    "## Captured answers",
    ...(workspace.captures.length
      ? workspace.captures.flatMap((capture) => [
          `### ${capture.platform} | ${capture.keyword}`,
          `- Date: ${capture.date || "Not set"}`,
          `- Mentioned: ${capture.brandMentioned ? "Yes" : "No"}`,
          `- Cited: ${capture.cited ? "Yes" : "No"}`,
          ...capture.sources.map((source) => `- Source: ${source}`),
          "",
          capture.answer,
          ""
        ])
      : ["No captured answers yet.", ""]),
    "## Web snapshot domains",
    ...(workspace.citationOpportunities.length
      ? workspace.citationOpportunities.map((item) => `- ${item.domain}: ${item.count} appearances`)
      : ["No web snapshot fetched yet."])
  ].join("\n");
}

function exportMarkdown() {
  if (!state.currentWorkspace) return;

  const blob = new Blob([buildMarkdownReport(state.currentWorkspace)], {
    type: "text/markdown;charset=utf-8"
  });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `${slugify(state.currentWorkspace.brand || "aeo-tracker-report")}.md`;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(link.href);
}

function saveSettings() {
  if (!hasElement(elements.modelSelect) || !hasElement(elements.aiModeSelect) || !hasElement(elements.aiStatus)) return;
  state.settings = {
    model: elements.modelSelect.value,
    aiMode: elements.aiModeSelect.value
  };
  saveState();
  elements.aiStatus.textContent = "Settings saved. API key overrides remain tab-only.";
}

function buildAiModeInstruction(mode) {
  if (mode === "content-brief") {
    return "Prioritize content gaps, answer formatting, and citation-friendly page structures.";
  }
  if (mode === "citation-strategy") {
    return "Prioritize authority-building, source acquisition, and domain-level citation tactics.";
  }
  return "Prioritize an executive action plan with fast wins and a clear measurement loop.";
}

function extractOutputText(data) {
  if (typeof data.output_text === "string" && data.output_text.trim()) {
    return data.output_text.trim();
  }

  const messageTexts = [];
  for (const item of data.output || []) {
    for (const content of item.content || []) {
      if (typeof content.text === "string" && content.text.trim()) {
        messageTexts.push(content.text.trim());
      }
    }
  }

  return messageTexts.join("\n").trim();
}

function normalizeAiPlan(parsed) {
  return {
    executive_summary: parsed.executive_summary,
    visibility_diagnosis: parsed.visibility_diagnosis,
    quick_wins: parsed.quick_wins.slice(0, 6),
    content_moves: parsed.content_moves.slice(0, 6),
    authority_signals: parsed.authority_signals.slice(0, 6),
    measurement_plan: parsed.measurement_plan.slice(0, 6)
  };
}

async function generateAiPlan() {
  if (!hasElement(elements.aiStatus)) return;
  if (!state.currentWorkspace) {
    elements.aiStatus.textContent = "Run the tracker first so the AI has workspace context.";
    return;
  }

  elements.aiStatus.textContent = "Calling the local AI backend...";

  try {
    const response = await fetch("/api/generate", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        apiKey: elements.apiKeyInput.value.trim(),
        requestBody: {
          model: state.settings.model,
          text: {
            format: {
              type: "json_schema",
              ...aiResponseSchema
            }
          },
          input: [
            {
              role: "developer",
              content: [
                {
                  type: "input_text",
                  text: `You are an answer-engine optimization strategist. ${buildAiModeInstruction(
                    state.settings.aiMode
                  )} Base the plan on the supplied workspace and be concrete.`
                }
              ]
            },
            {
              role: "user",
              content: [
                {
                  type: "input_text",
                  text: JSON.stringify(
                    {
                      brand: state.currentWorkspace.brand,
                      domain: state.currentWorkspace.domain,
                      goal: state.currentWorkspace.goal,
                      market: state.currentWorkspace.market,
                      platforms: state.currentWorkspace.platforms,
                      metrics: state.currentWorkspace.metrics,
                      competitors: state.currentWorkspace.competitorSummary,
                      keywordRows: state.currentWorkspace.keywordRows,
                      captures: state.currentWorkspace.captures,
                      citationOpportunities: state.currentWorkspace.citationOpportunities,
                      recommendations: state.currentWorkspace.recommendations
                    },
                    null,
                    2
                  )
                }
              ]
            }
          ]
        }
      })
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      throw new Error(errorData.error || `AI request failed with status ${response.status}`);
    }

    const data = await response.json();
    const parsed = normalizeAiPlan(JSON.parse(extractOutputText(data)));
    state.latestAiPlan = parsed;
    state.currentWorkspace = { ...state.currentWorkspace, aiPlan: parsed, updatedAt: new Date().toISOString() };
    upsertWorkspace(state.currentWorkspace);
    renderRecommendations(state.currentWorkspace);
    elements.aiStatus.textContent = "AI action plan generated.";
  } catch (error) {
    elements.aiStatus.textContent = `AI call failed: ${error.message}`;
  }
}

async function fetchWebSnapshot() {
  if (!hasElement(elements.trackerStatus)) return;
  if (!state.currentWorkspace) {
    const payload = collectPayload();
    if (!payload.brand || !payload.keywords.length) {
      elements.trackerStatus.textContent = "Add a brand and at least one prompt before fetching a snapshot.";
      return;
    }
    state.currentWorkspace = buildWorkspace(payload);
  }

  const keywords = state.currentWorkspace.keywords.slice(0, 3);
  if (!keywords.length) {
    elements.trackerStatus.textContent = "Add at least one tracked prompt before fetching a snapshot.";
    return;
  }

  elements.trackerStatus.textContent = "Fetching web snapshots through the local backend...";

  try {
    const results = [];
    for (const keyword of keywords) {
      const response = await fetch(`/api/serp?q=${encodeURIComponent(keyword)}`);
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || `Snapshot request failed with status ${response.status}`);
      }
      results.push({ keyword, results: data.results || [] });
    }

    state.currentWorkspace = buildWorkspace({
      ...state.currentWorkspace,
      snapshots: results,
      updatedAt: new Date().toISOString()
    });
    upsertWorkspace(state.currentWorkspace);
    renderWorkspace(state.currentWorkspace);
    elements.trackerStatus.textContent = `Fetched ${results.length} web snapshot${results.length === 1 ? "" : "s"} for the current workspace.`;
  } catch (error) {
    elements.trackerStatus.textContent = `Web snapshot failed: ${error.message}`;
  }
}

function addCapture() {
  if (!hasElement(elements.captureStatus)) return;
  if (!state.currentWorkspace) {
    elements.captureStatus.textContent = "Run the tracker first so the capture has a workspace to attach to.";
    return;
  }

  const answer = elements.captureAnswer.value.trim();
  const keyword = elements.captureKeyword.value.trim();

  if (!answer || !keyword) {
    elements.captureStatus.textContent = "Add both a prompt and the captured answer before saving.";
    return;
  }

  const capture = {
    id: `capture-${Date.now()}`,
    platform: elements.capturePlatform.value,
    keyword,
    date: elements.captureDate.value,
    answer,
    sources: normalizeLines(elements.captureSources.value)
  };

  state.currentWorkspace = buildWorkspace({
    ...state.currentWorkspace,
    captures: [...state.currentWorkspace.captures, capture],
    updatedAt: new Date().toISOString()
  });

  upsertWorkspace(state.currentWorkspace);
  renderWorkspace(state.currentWorkspace);

  elements.captureAnswer.value = "";
  elements.captureKeyword.value = "";
  elements.captureSources.value = "";
  elements.captureStatus.textContent = "Captured answer saved and folded into the tracker score.";
}

async function runPageAudit() {
  const url = elements.pageAuditUrl.value.trim();
  const keyword = elements.pageAuditKeyword.value.trim();

  if (!url) {
    elements.pageAuditStatus.textContent = "Enter a page URL before running the audit.";
    return;
  }

  elements.pageAuditStatus.textContent = "Fetching the page and reviewing on-page SEO signals...";

  try {
    const response = await fetch("/api/page-audit", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ url, keyword })
    });
    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || `Audit request failed with status ${response.status}`);
    }

    const audit = {
      ...data,
      id: `${data.finalUrl}|${(data.targetKeyword || "").toLowerCase()}`
    };

    upsertPageAudit(audit);
    renderPageAudit(audit);
    elements.pageAuditStatus.textContent = "Page audit complete. Recommendations are based strictly on on-page SEO factors.";
  } catch (error) {
    elements.pageAuditStatus.textContent = `Page audit failed: ${error.message}`;
  }
}

function runTracker() {
  if (!hasElement(elements.brand) || !hasElement(elements.keywords)) return null;
  const payload = collectPayload();
  if (!payload.brand || !payload.keywords.length) return null;

  const workspace = buildWorkspace(payload);
  state.currentWorkspace = workspace;
  state.latestAiPlan = workspace.aiPlan || null;
  renderWorkspace(workspace);
  renderWorkspaces();
    elements.trackerStatus.textContent = `Built a workspace baseline for ${workspace.brand}.`;
  return workspace;
}

function hydrateSettings() {
  if (!hasElement(elements.modelSelect) || !hasElement(elements.aiModeSelect)) return;
  elements.modelSelect.value = state.settings.model || "gpt-5.4-mini";
  elements.aiModeSelect.value = state.settings.aiMode || "action-plan";
}

if (hasElement(elements.form)) {
  elements.form.addEventListener("submit", (event) => {
    event.preventDefault();
    runTracker();
  });
}

if (hasElement(elements.pageAuditForm)) {
  elements.pageAuditForm.addEventListener("submit", (event) => {
    event.preventDefault();
    runPageAudit();
  });
}

if (hasElement(elements.fetchSnapshotButton)) {
  elements.fetchSnapshotButton.addEventListener("click", fetchWebSnapshot);
}

if (hasElement(elements.saveWorkspaceButton)) {
  elements.saveWorkspaceButton.addEventListener("click", () => {
    const workspace = state.currentWorkspace || runTracker();
    if (!workspace) return;
    upsertWorkspace(workspace);
    if (hasElement(elements.trackerStatus)) {
      elements.trackerStatus.textContent = `Saved workspace for ${workspace.brand}.`;
    }
  });
}

if (hasElement(elements.exportMarkdownButton)) {
  elements.exportMarkdownButton.addEventListener("click", exportMarkdown);
}

if (hasElement(elements.authority)) {
  elements.authority.addEventListener("input", setAuthorityLabel);
}

if (hasElement(elements.addCaptureButton)) {
  elements.addCaptureButton.addEventListener("click", addCapture);
}

if (hasElement(elements.saveSettingsButton)) {
  elements.saveSettingsButton.addEventListener("click", saveSettings);
}

if (hasElement(elements.generateAiButton)) {
  elements.generateAiButton.addEventListener("click", generateAiPlan);
}

setAuthorityLabel();
hydrateSettings();
renderScoreboard(null);
renderSummary(null);
renderPlatformBoard(null);
renderKeywordBoard(null);
renderCompetitorBoard(null);
renderCaptures(null);
  renderCitationBoard(null);
renderRecommendations(null);
renderPageAudit(state.pageAudits[0] || null);
renderWorkspaces();
if (hasElement(elements.captureDate)) {
  elements.captureDate.value = new Date().toISOString().slice(0, 10);
}
