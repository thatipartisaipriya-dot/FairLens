import csv
import io
import json
import sqlite3
from collections import defaultdict
from pathlib import Path

from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.staticfiles import StaticFiles

PROJECT_FOLDER = Path(__file__).resolve().parent
DATABASE_PATH = PROJECT_FOLDER / "fairlens.db"

app = FastAPI(title="FairLens")


def initialize_database():
    with sqlite3.connect(DATABASE_PATH) as connection:
        connection.execute(
            """
            CREATE TABLE IF NOT EXISTS audits (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                filename TEXT NOT NULL,
                rows_analyzed INTEGER NOT NULL,
                overall_accuracy REAL NOT NULL,
                groups_json TEXT NOT NULL,
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
            )
            """
        )


initialize_database()


@app.get("/api/health")
def health_check():
    return {"status": "ok", "message": "FairLens backend is running"}


@app.post("/api/audit")
async def audit_csv(file: UploadFile = File(...)):
    if not file.filename or not file.filename.lower().endswith(".csv"):
        raise HTTPException(status_code=400, detail="Please upload a CSV file.")

    contents = await file.read()

    try:
        text = contents.decode("utf-8-sig")
        reader = csv.DictReader(io.StringIO(text))
    except (UnicodeDecodeError, csv.Error):
        raise HTTPException(status_code=400, detail="Could not read this CSV file.")

    required_columns = {"group", "actual", "predicted"}
    available_columns = {
        name.strip() for name in reader.fieldnames if name
    } if reader.fieldnames else set()

    if not required_columns.issubset(available_columns):
        raise HTTPException(
            status_code=400,
            detail="CSV must contain group, actual, and predicted columns.",
        )

    total = 0
    correct = 0
    groups = defaultdict(lambda: {"rows": 0, "correct": 0, "selected": 0, "tp": 0, "fp": 0, "tn": 0, "fn": 0})

    for line_number, row in enumerate(reader, start=2):
        if not row or all(value is None or not value.strip() for value in row.values()):
            continue

        group = (row.get("group") or "").strip()

        try:
            actual = int((row.get("actual") or "").strip())
            predicted = int((row.get("predicted") or "").strip())
        except ValueError:
            raise HTTPException(
                status_code=400,
                detail=f"Row {line_number}: actual and predicted must be 0 or 1.",
            )

        if not group or actual not in (0, 1) or predicted not in (0, 1):
            raise HTTPException(
                status_code=400,
                detail=(
                    f"Row {line_number}: group is required and "
                    "actual/predicted must be 0 or 1."
                ),
            )

        total += 1
        is_correct = actual == predicted
        correct += int(is_correct)

        groups[group]["rows"] += 1
        groups[group]["correct"] += int(is_correct)
        groups[group]["selected"] += predicted
        if actual == 1 and predicted == 1:
            groups[group]['tp'] += 1
        elif actual == 0 and predicted == 1:
            groups[group]['fp'] += 1
        elif actual == 0 and predicted == 0:
            groups[group]['tn'] += 1
        else:
            groups[group]['fn'] += 1

    if total == 0:
        raise HTTPException(status_code=400, detail="The CSV has no data rows.")

    group_results = []
    for name, stats in sorted(groups.items()):
        group_results.append(
            {
                "group": name,
                "rows": stats["rows"],
                "accuracy": stats["correct"] / stats["rows"],
                "selection_rate": stats["selected"] / stats["rows"],
                "true_positive_rate": stats["tp"] / (stats["tp"] + stats["fn"]) if stats["tp"] + stats["fn"] else None,
"false_positive_rate": stats["fp"] / (stats["fp"] + stats["tn"]) if stats["fp"] + stats["tn"] else None,
"confusion": {"tp": stats["tp"], "fp": stats["fp"], "tn": stats["tn"], "fn": stats["fn"]},
            }
        )

    overall_accuracy = correct / total
    selection_rates = [
        group["selection_rate"] for group in group_results
    ]
    selection_rate_gap = (
        max(selection_rates) - min(selection_rates)
        if len(selection_rates) >= 2
        else None
    )

    with sqlite3.connect(DATABASE_PATH) as connection:
        cursor = connection.execute(
            """
            INSERT INTO audits
                (filename, rows_analyzed, overall_accuracy, groups_json)
            VALUES (?, ?, ?, ?)
            """,
            (file.filename, total, overall_accuracy, json.dumps(group_results)),
        )
        audit_id = cursor.lastrowid

    return {
        "audit_id": audit_id,
        "rows_analyzed": total,
        "overall_accuracy": overall_accuracy,
        "selection_rate_gap": selection_rate_gap,
        "groups": group_results,
        "note": (
            "These metrics describe this dataset; they do not prove "
            "that a model is fair or unfair."
        ),
    }


@app.get("/api/reports")
def list_reports():
    with sqlite3.connect(DATABASE_PATH) as connection:
        connection.row_factory = sqlite3.Row
        rows = connection.execute(
            """
            SELECT id, filename, rows_analyzed, overall_accuracy,
                   groups_json, created_at
            FROM audits
            ORDER BY id DESC
            LIMIT 20
            """
        ).fetchall()

    return [
        {
            "audit_id": row["id"],
            "filename": row["filename"],
            "rows_analyzed": row["rows_analyzed"],
            "overall_accuracy": row["overall_accuracy"],
            "groups": json.loads(row["groups_json"]),
            "created_at": row["created_at"],
        }
        for row in rows
    ]


app.mount(
    "/",
    StaticFiles(directory=PROJECT_FOLDER / "static", html=True),
    name="website",
)