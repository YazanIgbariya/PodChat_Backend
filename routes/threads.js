const express = require("express");
const router = express.Router();
const admin = require("../utils/firebaseAdmin");
const db = admin.firestore();
const natural = require("natural");
const stopWords = require("stopwords").english;

//  POST /thread (Create new thread)
router.post("/", async (req, res) => {
  const {
    title,
    description,
    createdBy,
    category,
    access,
    enableAI,
    enableIntent,
    allowAnon,
  } = req.body;

  if (!title || !createdBy) {
    return res.status(400).json({ error: "Missing title or createdBy" });
  }

  try {
    const newThread = {
      title,
      description: description || "",
      createdBy,
      category: category || "General",
      access: access || "public",
      enableAI: !!enableAI,
      allowAnon: !!allowAnon,
      enableIntent: enableIntent !== false,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      participants: 1,
      starredBy: [],
      status: "Active",
      summary: "",
    };

    const threadRef = await db.collection("threads").add(newThread);

    await db
      .collection("threads")
      .doc(threadRef.id)
      .collection("participants")
      .doc(createdBy)
      .set({
        joinedAt: new Date(),
      });

    res.json({ id: threadRef.id, ...newThread });
  } catch (err) {
    console.error("Create thread error:", err);
    res.status(500).json({ error: "Failed to create thread" });
  }
});

//  POST /thread/:id/join
router.post("/:id/join", async (req, res) => {
  const threadId = req.params.id;
  const { uid } = req.body;

  if (!uid) return res.status(400).json({ error: "Missing uid" });

  const participantRef = db
    .collection("threads")
    .doc(threadId)
    .collection("participants")
    .doc(uid);

  try {
    const exists = await participantRef.get();
    if (!exists.exists) {
      await participantRef.set({ joinedAt: new Date() });
      await db
        .collection("threads")
        .doc(threadId)
        .update({
          participants: admin.firestore.FieldValue.increment(1),
        });
    }
    res.json({ success: true });
  } catch (err) {
    console.error("Join thread error:", err);
    res.status(500).json({ error: "Failed to join thread" });
  }
});

//  POST /thread/:id/leave
router.post("/:id/leave", async (req, res) => {
  const threadId = req.params.id;
  const { uid } = req.body;

  if (!uid) return res.status(400).json({ error: "Missing uid" });

  const participantRef = db
    .collection("threads")
    .doc(threadId)
    .collection("participants")
    .doc(uid);

  try {
    const exists = await participantRef.get();
    if (exists.exists) {
      await participantRef.delete();
      await db
        .collection("threads")
        .doc(threadId)
        .update({
          participants: admin.firestore.FieldValue.increment(-1),
        });
    }
    res.json({ success: true });
  } catch (err) {
    console.error("Leave thread error:", err);
    res.status(500).json({ error: "Failed to leave thread" });
  }
});

//  DELETE /thread/:id
router.delete("/:id", async (req, res) => {
  const threadId = req.params.id;
  const { uid } = req.body;

  if (!uid) return res.status(400).json({ error: "Missing uid" });

  const threadRef = db.collection("threads").doc(threadId);
  const threadSnap = await threadRef.get();

  if (!threadSnap.exists)
    return res.status(404).json({ error: "Thread not found" });

  const threadData = threadSnap.data();
  if (threadData.createdBy !== uid) {
    return res.status(403).json({ error: "Unauthorized: not the creator" });
  }

  try {
    // delete subcollections: messages and participants
    const messagesSnap = await threadRef.collection("messages").get();
    const participantsSnap = await threadRef.collection("participants").get();

    const batch = db.batch();
    messagesSnap.forEach((doc) => batch.delete(doc.ref));
    participantsSnap.forEach((doc) => batch.delete(doc.ref));
    batch.delete(threadRef);
    await batch.commit();

    res.json({ success: true });
  } catch (err) {
    console.error("Delete thread error:", err);
    res.status(500).json({ error: "Failed to delete thread" });
  }
});

//  POST /thread/:id/star
router.post("/:id/star", async (req, res) => {
  const threadId = req.params.id;
  const { uid, starred } = req.body;

  if (!uid || starred === undefined)
    return res.status(400).json({ error: "Missing uid or starred" });

  const threadRef = db.collection("threads").doc(threadId);

  try {
    await threadRef.update({
      starredBy: starred
        ? admin.firestore.FieldValue.arrayUnion(uid)
        : admin.firestore.FieldValue.arrayRemove(uid),
    });
    res.json({ success: true });
  } catch (err) {
    console.error("Star toggle error:", err);
    res.status(500).json({ error: "Failed to toggle star" });
  }
});

router.post("/:id/wordcloud", async (req, res) => {
  const threadId = req.params.id;
  const messagesRef = db
    .collection("threads")
    .doc(threadId)
    .collection("messages");

  try {
    const snapshot = await messagesRef.get();
    const allText = snapshot.docs.map((doc) => doc.data().text || "").join(" ");

    const tokenizer = new natural.WordTokenizer();
    const tokens = tokenizer.tokenize(allText.toLowerCase());

    const frequencies = {};
    for (let raw of tokens) {
      const word = raw.replace(/[^\w]/g, "").toLowerCase(); // remove special chars

      if (
        word.length < 2 ||
        stopWords.includes(word) ||
        !/^[a-z]+$/.test(word) // only allow real alphabet words
      )
        continue;

      frequencies[word] = (frequencies[word] || 0) + 1;
    }

    res.json({ frequencies });
  } catch (err) {
    console.error("Word cloud error:", err);
    res.status(500).json({ error: "Failed to generate word cloud" });
  }
});

module.exports = router;
