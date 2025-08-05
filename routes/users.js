const express = require("express");
const admin = require("../utils/firebaseAdmin");
const router = express.Router();
const db = admin.firestore();

// GET /user/:uid/participatedThreads
router.get("/:uid/participatedThreads", async (req, res) => {
  const { uid } = req.params;

  try {
    const threadsRef = db.collection("threads");
    const allThreads = await threadsRef.get();

    const participated = [];

    for (const doc of allThreads.docs) {
      const participantRef = threadsRef
        .doc(doc.id)
        .collection("participants")
        .doc(uid);
      const participantSnap = await participantRef.get();
      if (participantSnap.exists) {
        participated.push(doc.id);
      }
    }

    res.json({ threadIds: participated });
  } catch (err) {
    console.error("Error fetching participated threads:", err);
    res.status(500).json({ error: "Internal server error" });
  }
});

// GET /user/:uid/createdThreads
router.get("/:uid/createdThreads", async (req, res) => {
  const { uid } = req.params;

  try {
    const threadsSnap = await db
      .collection("threads")
      .where("createdBy", "==", uid)
      .orderBy("createdAt", "desc")
      .get();

    const threads = threadsSnap.docs.map((doc) => ({
      id: doc.id,
      ...doc.data(),
    }));

    res.json({ threads });
  } catch (err) {
    console.error("Error fetching created threads:", err);
    res.status(500).json({ error: "Failed to fetch created threads" });
  }
});

module.exports = router;
