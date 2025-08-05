const express = require("express");
const fs = require("fs");
const { spawn } = require("child_process");
const path = require("path");
const admin = require("../utils/firebaseAdmin");

const router = express.Router();
const db = admin.firestore();

// GET /admin/intent-metrics (already existed)
router.get("/intent-metrics", (req, res) => {
  fs.readFile("./intent_eval_metrics.json", "utf8", (err, data) => {
    if (err) return res.status(500).json({ error: "Failed to read metrics" });
    res.json(JSON.parse(data));
  });
});

// POST /admin/rouge-eval
router.post("/rouge-eval", async (req, res) => {
  const { threadId } = req.body;

  console.log("➡️ Incoming threadId:", threadId);

  if (!threadId) {
    console.warn("No threadId provided");
    return res.status(400).json({ error: "Missing threadId" });
  }

  try {
    const threadRef = db.collection("threads").doc(threadId);
    const threadSnap = await threadRef.get();

    if (!threadSnap.exists) {
      console.warn("Thread not found in Firestore");
      return res.status(404).json({ error: "Thread not found" });
    }

    const { summary, referenceSummary } = threadSnap.data();

    console.log("Summary length:", summary?.length || 0);
    console.log("Reference summary length:", referenceSummary?.length || 0);

    if (!summary || !referenceSummary) {
      console.warn("Missing either summary or referenceSummary");
      return res
        .status(400)
        .json({ error: "Missing summary or reference summary" });
    }

    const scriptPath = path.join(__dirname, "../rouge_eval_runner.py");
    const python = spawn("python", [scriptPath]);

    let output = "";

    python.stdout.on("data", (data) => {
      output += data.toString();
    });

    python.stderr.on("data", (err) => {
      console.error("ROUGE stderr:", err.toString());
    });

    python.on("close", (code) => {
      console.log("Python process exited with code:", code);
      try {
        const result = JSON.parse(output);
        if (result.error) throw new Error(result.error);
        console.log("ROUGE result:", result);
        return res.json(result);
      } catch (err) {
        console.error("Failed to parse ROUGE result:", output);
        return res.status(500).json({ error: "Failed to compute ROUGE" });
      }
    });

    const inputData = JSON.stringify({
      reference: referenceSummary,
      generated: summary,
    });

    console.log("📤 Sending to Python:", inputData);
    python.stdin.write(inputData);
    python.stdin.end();
  } catch (err) {
    console.error("ROUGE eval error:", err);
    return res.status(500).json({ error: "Internal error" });
  }
});

module.exports = router;
