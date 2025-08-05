require("dotenv").config();
const express = require("express");
const cors = require("cors");
const axios = require("axios");
const admin = require("firebase-admin");
const adminRoutes = require("./routes/admin");
const threadRoutes = require("./routes/threads");
const userRoutes = require("./routes/users");
const messageRoutes = require("./routes/messages");
const { OpenAI } = require("openai");

if (!admin.apps.length) {
  const serviceAccount = require("./serviceAccountKey.json");
  admin.initializeApp({
    credential: admin.credential.cert(serviceAccount),
  });
}

const db = admin.firestore();
const app = express();
const PORT = 5000;

app.use(cors());
app.use(express.json());

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

app.post("/summarize", async (req, res) => {
  const { threadId, triggeredByCreator } = req.body;

  if (!threadId) {
    return res.status(400).json({ error: "Missing threadId" });
  }

  try {
    const threadRef = db.collection("threads").doc(threadId);
    const threadDoc = await threadRef.get();
    const threadData = threadDoc.data();

    if (threadData?.enableAI === false) {
      return res.status(403).json({
        error: "Summarization is disabled for this thread.",
      });
    }

    const messagesRef = threadRef.collection("messages");

    const snapshot = await messagesRef
      .orderBy("timestamp", "desc")
      .limit(50)
      .get();

    const messages = snapshot.docs.reverse().map((doc) => doc.data().text);
    const text = messages.join(" ");

    if (messages.length < 2 || text.length < 30) {
      return res.status(400).json({
        error: "Please add more messages before summarizing (minimum 2).",
      });
    }

    const totalMessagesSnapshot = await messagesRef.get();
    const totalMessageCount = totalMessagesSnapshot.size;
    const lastSummaryCount = threadData.lastSummaryMessageCount || 0;

    if (!triggeredByCreator && totalMessageCount - lastSummaryCount < 10) {
      return res.status(429).json({
        error:
          "Need 10 new messages since the last summary to auto-summarize again.",
      });
    }

    let summary = "";
    try {
      console.log("Calling OpenAI GPT-3.5 summarizer...");

      const response = await openai.chat.completions.create({
        model: "gpt-3.5-turbo",
        messages: [
          {
            role: "system",
            content:
              "You are a helpful assistant. Summarize this multi-person group conversation from a narrator's perspective. Focus on what the users are talking about overall, not individual messages.",
          },
          {
            role: "user",
            content: text,
          },
        ],
        temperature: 0.7,
        max_tokens: 200,
      });

      summary = response.choices[0]?.message?.content?.trim();
    } catch (gptErr) {
      console.error("GPT summarizer failed:", gptErr.message);
      return res.status(500).json({ error: "GPT summarization failed." });
    }

    const summaryMessage = {
      senderId: "system",
      senderName: "AI Summary",
      senderPhotoURL: "",
      text: summary || "Summary not available.",
      timestamp: new Date(),
      type: "summary",
    };

    await threadRef.collection("messages").add(summaryMessage);
    await threadRef.update({
      summary: summary,
      lastSummaryAt: new Date(),
      lastSummaryMessageCount: totalMessageCount,
    });

    res.json({ summary });
  } catch (err) {
    console.error("Summarization Error:", err?.response?.data || err.message);
    res.status(500).json({ error: "Summarization failed" });
  }
});

app.use("/thread", threadRoutes);
app.use("/user", userRoutes);
app.use("/message", messageRoutes);
app.use("/admin", adminRoutes);

app.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
});
