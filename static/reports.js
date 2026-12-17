const reportsStatus = document.querySelector("#reports-status");
const reportsList = document.querySelector("#reports-list");

async function loadReports() {
  try {
    const response = await fetch("/api/reports");
    if (!response.ok) {
      throw new Error("FairLens could not load the saved reports.");
    }

    const reports = await response.json();
    reportsList.replaceChildren();
    reportsStatus.textContent = reports.length + " report" + (reports.length === 1 ? "" : "s") + " saved";

    if (reports.length === 0) {
      const emptyMessage = document.createElement("p");
      emptyMessage.className = "empty-reports";
      emptyMessage.textContent = "No reports yet. Start an audit from the dashboard to create one.";
      reportsList.appendChild(emptyMessage);
      return;
    }

    for (const report of reports) {
      const card = document.createElement("article");
      card.className = "report-card";

      const heading = document.createElement("h3");
      heading.textContent = report.filename;
      card.appendChild(heading);

      const summary = document.createElement("p");
      summary.className = "report-summary";
      summary.textContent = report.rows_analyzed + " rows analyzed · " + (report.overall_accuracy * 100).toFixed(1) + "% overall accuracy · saved " + report.created_at + " UTC";
      card.appendChild(summary);

      const groupHeading = document.createElement("h4");
      groupHeading.textContent = "Group results";
      card.appendChild(groupHeading);

      const groupList = document.createElement("ul");
      for (const group of report.groups) {
        const item = document.createElement("li");
        item.textContent = group.group + ": " + group.rows + " rows · " + (group.accuracy * 100).toFixed(1) + "% accuracy · " + (group.selection_rate * 100).toFixed(1) + "% selection rate";
        groupList.appendChild(item);
      }
      card.appendChild(groupList);
      reportsList.appendChild(card);
    }
  } catch (error) {
    reportsStatus.textContent = error.message;
  }
}

loadReports();