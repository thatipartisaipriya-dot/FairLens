const fileInput = document.querySelector("#csv-file");
const fileStatus = document.querySelector("#file-status");

const analyzeButton = document.createElement("button");
analyzeButton.type = "button";
analyzeButton.textContent = "Analyze CSV";
analyzeButton.hidden = true;

const resultsArea = document.createElement("section");
resultsArea.setAttribute("aria-live", "polite");

const historyArea = document.createElement("section");
historyArea.setAttribute("aria-live", "polite");

fileStatus.insertAdjacentElement("afterend", analyzeButton);
analyzeButton.insertAdjacentElement("afterend", resultsArea);
resultsArea.insertAdjacentElement("afterend", historyArea);


async function loadSavedReports() {
  try {
    const response = await fetch("/api/reports");

    if (!response.ok) {
      throw new Error("Could not load saved reports.");
    }

    const reports = await response.json();
    historyArea.replaceChildren();

    const heading = document.createElement("h3");
    heading.textContent = "Recent saved audits";
    historyArea.appendChild(heading);

    if (reports.length === 0) {
      const message = document.createElement("p");
      message.textContent = "No saved audits yet. Analyze a CSV to save your first report.";
      historyArea.appendChild(message);
      return;
    }

    const list = document.createElement("ul");

    for (const report of reports) {
      const item = document.createElement("li");
      item.textContent =
        `${report.filename} · ${report.rows_analyzed} rows · ` +
        `${(report.overall_accuracy * 100).toFixed(1)}% accuracy · ` +
        `saved ${report.created_at} UTC`;
      list.appendChild(item);
    }

    historyArea.appendChild(list);
  } catch (error) {
    historyArea.textContent = error.message;
  }
}


fileInput.addEventListener("change", () => {
  const file = fileInput.files[0];
  resultsArea.replaceChildren();

  if (!file) {
    fileStatus.textContent = "No file selected yet.";
    analyzeButton.hidden = true;
    return;
  }

  if (!file.name.toLowerCase().endsWith(".csv")) {
    fileStatus.textContent = "Please choose a CSV file.";
    fileInput.value = "";
    analyzeButton.hidden = true;
    return;
  }

  fileStatus.textContent = `Selected file: ${file.name}`;
  analyzeButton.hidden = false;
});


analyzeButton.addEventListener("click", async () => {
  const file = fileInput.files[0];
  if (!file) return;

  analyzeButton.disabled = true;
  analyzeButton.textContent = "Analyzing…";
  fileStatus.textContent = "Sending CSV to FairLens…";
  resultsArea.replaceChildren();

  try {
    const formData = new FormData();
    formData.append("file", file);

    const response = await fetch("/api/audit", {
      method: "POST",
      body: formData,
    });

    const result = await response.json();

    if (!response.ok) {
      throw new Error(result.detail || "Could not analyze this CSV.");
    }

    fileStatus.textContent = "Analysis complete.";

    const heading = document.createElement("h3");
    heading.textContent = "Audit results";
    resultsArea.appendChild(heading);

    const summary = document.createElement("p");
    summary.textContent =
      `Rows analyzed: ${result.rows_analyzed} · ` +
      `Overall accuracy: ${(result.overall_accuracy * 100).toFixed(1)}%`;
    resultsArea.appendChild(summary);

    const groupHeading = document.createElement("h4");
    groupHeading.textContent = "Results by group";
    resultsArea.appendChild(groupHeading);
    const metricHelp = document.createElement('p'); metricHelp.className = 'metric-help'; metricHelp.textContent = 'TPR shows how many actual positive cases were correctly found. FPR shows how many actual negative cases were incorrectly marked positive. A rate may show N/A when its denominator is zero.'; resultsArea.appendChild(metricHelp);

    const list = document.createElement("ul");

    for (const group of result.groups) {
      const item = document.createElement("li");
      item.textContent =
        `${group.group}: ${group.rows} rows · ` +
        `accuracy ${(group.accuracy * 100).toFixed(1)}% · ` +
        `selection rate ${(group.selection_rate * 100).toFixed(1)}%`;
        item.className = 'group-metric-card'; item.textContent += ' · True positive rate: ' + (group.true_positive_rate == null ? 'N/A' : (group.true_positive_rate * 100).toFixed(1) + '%') + ' · False positive rate: ' + (group.false_positive_rate == null ? 'N/A' : (group.false_positive_rate * 100).toFixed(1) + '%') + ' · TP/FP/TN/FN: ' + group.confusion.tp + '/' + group.confusion.fp + '/' + group.confusion.tn + '/' + group.confusion.fn;
        item.style.setProperty('--accuracy', (group.accuracy * 100).toFixed(1) + '%');
      list.appendChild(item);
    }

    resultsArea.appendChild(list);

    const note = document.createElement("p");
    note.textContent = result.note;
    resultsArea.appendChild(note);
    const exportButton = document.createElement('button'); exportButton.className = 'secondary-button'; exportButton.textContent = 'Download audit report (JSON)'; exportButton.addEventListener('click', () => { const blob = new Blob([JSON.stringify(result, null, 2)], { type: 'application/json' }); const link = document.createElement('a'); link.href = URL.createObjectURL(blob); link.download = 'fairlens-audit-report.json'; link.click(); URL.revokeObjectURL(link.href); }); resultsArea.appendChild(exportButton);

    loadSavedReports();
  } catch (error) {
    fileStatus.textContent = error.message;
  } finally {
    analyzeButton.disabled = false;
    analyzeButton.textContent = "Analyze CSV";
  }
});


loadSavedReports();

