const express = require("express");
const router = express.Router();
const admin = require("firebase-admin");
const { spawn } = require("child_process");
const path = require("path");

const db = admin.firestore();

//  Local intent classification
function classifyIntent(text) {
  return new Promise((resolve, reject) => {
    const scriptPath = path.join(__dirname, "../intent_classifier_runner.py");
    const python = spawn("python", [scriptPath]);

    let result = "";

    python.stdout.on("data", (data) => {
      result += data.toString();
    });

    python.stderr.on("data", (data) => {
      console.error("Python stderr:", data.toString());
    });

    python.on("close", (code) => {
      try {
        const prediction = JSON.parse(result);
        resolve(prediction?.label || null);
      } catch (err) {
        console.error("Failed to parse intent:", result);
        reject(err);
      }
    });

    python.stdin.write(text + "\n");
    python.stdin.end();
  });
}

// POST /message/send
router.post("/send", async (req, res) => {
  const { threadId, senderId, senderName, senderPhotoURL, text } = req.body;

  if (!threadId || !senderId || !text) {
    return res.status(400).json({ error: "Missing required fields" });
  }

  try {
    const threadRef = db.collection("threads").doc(threadId);
    const threadSnap = await threadRef.get();
    const threadData = threadSnap.data();

    const intentEnabled = threadData?.enableIntent !== false; //  treat undefined as true

    // Save message first (without intent)
    const messageData = {
      senderId,
      senderName,
      senderPhotoURL,
      text,
      timestamp: admin.firestore.FieldValue.serverTimestamp(),
      intent: null,
    };

    const messageRef = await threadRef.collection("messages").add(messageData);

    //  Run intent classifier ONLY if thread allows it
    if (intentEnabled) {
      classifyIntent(text)
        .then((intent) => {
          if (intent) {
            messageRef.update({ intent });
          }
        })
        .catch((err) => {
          console.error("Intent classification failed:", err.message || err);
        });
    }

    //  Update thread's last message timestamp
    await threadRef.update({
      lastMessageTimestamp: admin.firestore.FieldValue.serverTimestamp(),
    });

    return res.status(200).json({ success: true, messageId: messageRef.id });
  } catch (err) {
    console.error("Send message failed:", err.message || err);
    return res.status(500).json({ error: "Failed to send message" });
  }
});

module.exports = router;
