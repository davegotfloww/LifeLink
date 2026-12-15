const express = require("express");
const bodyParser = require("body-parser");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const ADMIN_KEY = process.env.LIFELINK_ADMIN_KEY || "dev-admin-key";
const DATA_FILE = path.join(__dirname, "data.json");

const BLOOD_COMPATIBILITY = {
  "O-": ["O-", "O+", "A-", "A+", "B-", "B+", "AB-", "AB+"],
  "O+": ["O+", "A+", "B+", "AB+"],
  "A-": ["A-", "A+", "AB-", "AB+"],
  "A+": ["A+", "AB+"],
  "B-": ["B-", "B+", "AB-", "AB+"],
  "B+": ["B+", "AB+"],
  "AB-": ["AB-", "AB+"],
  "AB+": ["AB+"],
};

/* --------------------------------------------------------------------------
   Simple JSON-file store. It keeps the same data shape the API always used,
   so the frontend and the API responses do not change.
   -------------------------------------------------------------------------- */
function normalizeUser(user = {}) {
  return {
    ...user,
    blood_type: user.blood_type || user.bloodType || "",
    hospital_name: user.hospital_name || user.hospitalName || "",
    support_level: user.support_level || user.supportLevel || "ready",
    pass_salt: user.pass_salt || user.passSalt || "",
    pass_hash: user.pass_hash || user.passHash || "",
    created_at: user.created_at || user.createdAt || new Date().toISOString(),
    updated_at: user.updated_at || user.updatedAt || user.created_at || new Date().toISOString(),
  };
}

function readStore() {
  const store = { users: [], requests: [], notifications: [] };
  if (!fs.existsSync(DATA_FILE)) return store;

  try {
    const parsed = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
    store.users = (Array.isArray(parsed.users) ? parsed.users : []).map(normalizeUser);
    store.requests = Array.isArray(parsed.requests) ? parsed.requests : [];
    store.notifications = Array.isArray(parsed.notifications) ? parsed.notifications : [];
  } catch (error) {
    console.warn("Could not read data.json, starting with an empty store:", error.message);
  }
  return store;
}

const store = readStore();

function persist() {
  const tmp = `${DATA_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(store, null, 2));
  fs.renameSync(tmp, DATA_FILE);
}

app.use(bodyParser.json({ limit: "2mb" }));

// Never serve the data store or server source as static files.
app.use((req, res, next) => {
  const blocked = ["/data.json", "/server.js", "/package.json", "/package-lock.json"];
  if (blocked.includes(req.path.toLowerCase())) {
    return res.status(404).send("Not found");
  }
  return next();
});

app.use(express.static(path.join(__dirname)));

function uuid() {
  if (crypto.randomUUID) return crypto.randomUUID();
  return `id-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function hashPassword(password, salt = null) {
  salt = salt || crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return { salt, hash: derived };
}

function normalizeText(value = "") {
  return String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function locationMatchScore(donorLocation = "", requestLocation = "") {
  const donor = normalizeText(donorLocation);
  const request = normalizeText(requestLocation);

  if (!donor && !request) return 0;
  if (!donor || !request) return 0.15;
  if (donor === request) return 1;

  const donorTokens = donor.split(" ");
  const requestTokens = request.split(" ");
  const overlap = donorTokens.filter((token) => requestTokens.includes(token));
  const overlapRatio = overlap.length / Math.max(donorTokens.length, requestTokens.length, 1);

  if (overlapRatio > 0) return Math.min(1, 0.55 + overlapRatio);
  return 0.2;
}

function isBloodCompatible(donorType = "", requestType = "") {
  const donor = String(donorType || "").trim();
  const request = String(requestType || "").trim();
  if (!donor || !request) return false;
  return BLOOD_COMPATIBILITY[donor]?.includes(request) || donor === request;
}

function requestUrgencyScore(priority = "urgent") {
  const map = {
    critical: 1,
    urgent: 0.8,
    scheduled: 0.5,
    high: 0.9,
    medium: 0.6,
    low: 0.3,
  };
  return map[String(priority || "urgent").toLowerCase()] ?? 0.7;
}

function calculateMatchScore(donor = {}, request = {}) {
  if (!donor || !request) return 0;
  if (!isBloodCompatible(donor.blood_type, request.type)) return 0;

  const locationWeight = locationMatchScore(donor.location, request.place) * 35;
  const urgencyWeight = requestUrgencyScore(request.priority || request.tag || "urgent") * 30;
  const availabilityWeight = donor.support_level === "unavailable" ? 0 : donor.support_level === "limited" ? 12 : 18;
  const base = 45 + locationWeight + urgencyWeight + availabilityWeight;

  return Math.max(0, Math.min(100, Math.round(base)));
}

function safeUser(user) {
  if (!user) return null;
  const copy = {
    ...user,
    bloodType: user.bloodType || user.blood_type || "",
    hospitalName: user.hospitalName || user.hospital_name || "",
    supportLevel: user.supportLevel || user.support_level || "ready",
    verified: !!user.verified,
  };
  delete copy.pass_hash;
  delete copy.pass_salt;
  return copy;
}

function serializeRequest(request) {
  if (!request) return null;
  return {
    ...request,
    priority: request.priority || request.tag || "Urgent",
    requestedMinutes: request.requestedMinutes ?? request.requested_minutes ?? 0,
    hospitalId: request.hospitalId ?? request.hospital_id ?? null,
    hospitalName: request.hospitalName ?? request.hospital_name ?? null,
    hospitalLocation: request.hospitalLocation ?? request.hospital_location ?? "",
    createdAt: request.createdAt ?? request.created_at ?? new Date().toISOString(),
    updatedAt: request.updatedAt ?? request.updated_at ?? request.createdAt ?? request.created_at ?? new Date().toISOString(),
    status: request.status || "open",
  };
}

function serializeNotification(notification) {
  if (!notification) return null;
  return {
    ...notification,
    donorId: notification.donorId ?? notification.donor_id ?? null,
    requestId: notification.requestId ?? notification.request_id ?? null,
    matchScore: notification.matchScore ?? notification.match_score ?? 0,
    urgencyScore: notification.urgencyScore ?? notification.urgency_score ?? 0,
    createdAt: notification.createdAt ?? notification.created_at ?? new Date().toISOString(),
    readAt: notification.readAt ?? notification.read_at ?? null,
    sentAt: notification.sentAt ?? notification.sent_at ?? null,
  };
}

function findUserByEmail(email) {
  return store.users.find((user) => String(user.email || "").toLowerCase() === String(email || "").toLowerCase()) || null;
}

function findUserById(id) {
  return store.users.find((user) => String(user.id) === String(id)) || null;
}

function findRequestById(id) {
  return store.requests.find((request) => String(request.id) === String(id)) || null;
}

function buildNotificationMessage(donor, request, score) {
  const urgency = String(request.priority || request.tag || "Urgent").toLowerCase();
  const locationLabel = request.place || donor.location || "your area";
  return `Urgent ${request.type || "blood"} request in ${locationLabel}. Match score ${score}/100 and urgency is ${urgency}. Please respond if available.`;
}

function notifyEligibleDonors(request) {
  const donors = store.users
    .filter((user) => user.role === "donor" && (user.support_level || "ready") !== "unavailable")
    .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));

  const matches = [];

  for (const donor of donors) {
    const score = calculateMatchScore(donor, request);
    if (score < 55) continue;

    const message = buildNotificationMessage(donor, request, score);
    const notification = {
      id: uuid(),
      donor_id: donor.id,
      request_id: request.id,
      message,
      priority: request.priority || request.tag || "Urgent",
      location: request.place,
      urgency_score: Math.round(requestUrgencyScore(request.priority || request.tag || "urgent") * 100),
      match_score: score,
      status: "pending",
      created_at: new Date().toISOString(),
      sent_at: new Date().toISOString(),
      read_at: null,
    };

    store.notifications.unshift(notification);
    matches.push({
      id: notification.id,
      donorId: donor.id,
      requestId: request.id,
      message,
      matchScore: score,
      location: request.place,
    });
  }

  return matches;
}

app.get("/api/ping", (req, res) => {
  res.json({ ok: true, db: "json" });
});

app.post("/api/signup", (req, res) => {
  try {
    const { name, email, password, role, location, bloodType, hospitalName, contact, supportLevel } = req.body || {};

    if (!name || !email || !password || !role) {
      return res.status(400).json({ error: "Missing required fields" });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    if (findUserByEmail(normalizedEmail)) {
      return res.status(409).json({ error: "Account exists" });
    }

    const { salt, hash } = hashPassword(password);
    const timestamp = new Date().toISOString();
    const user = {
      id: `${role}-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
      name: String(name).trim(),
      email: normalizedEmail,
      role: String(role).trim(),
      location: location || "",
      blood_type: role === "donor" ? bloodType || "" : "",
      hospital_name: role === "hospital" ? hospitalName || "" : "",
      contact: contact || "",
      verified: role === "hospital" ? 0 : 1,
      support_level: supportLevel || "ready",
      pass_salt: salt,
      pass_hash: hash,
      created_at: timestamp,
      updated_at: timestamp,
    };

    store.users.unshift(user);
    persist();

    return res.json({ user: safeUser(user) });
  } catch (error) {
    console.error("signup route failed:", error);
    return res.status(500).json({ error: "Internal server error" });
  }
});

app.post("/api/login", (req, res) => {
  try {
    const { email, password } = req.body || {};
    if (!email || !password) {
      return res.status(400).json({ error: "Missing credentials" });
    }

    const user = findUserByEmail(String(email).trim().toLowerCase());
    if (!user) {
      return res.status(401).json({ error: "Invalid credentials" });
    }

    const { hash } = hashPassword(password, user.pass_salt);
    if (hash !== user.pass_hash) {
      return res.status(401).json({ error: "Invalid credentials" });
    }

    return res.json({ user: safeUser(user) });
  } catch (error) {
    console.error("login route failed:", error);
    return res.status(500).json({ error: "Internal server error" });
  }
});

app.get("/api/users", (req, res) => {
  try {
    const users = [...store.users].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
    res.json({ users: users.map((user) => safeUser(user)) });
  } catch (error) {
    console.error("user listing failed:", error);
    res.status(500).json({ error: "Internal server error" });
  }
});

app.get("/api/requests", (req, res) => {
  try {
    let requests = [...store.requests];

    if (req.query.status) {
      const status = String(req.query.status).toLowerCase();
      requests = requests.filter((request) => String(request.status || "open").toLowerCase() === status);
    }

    if (req.query.type) {
      const type = String(req.query.type).toLowerCase();
      requests = requests.filter((request) => String(request.type || "").toLowerCase().includes(type));
    }

    if (req.query.place) {
      const place = String(req.query.place).toLowerCase();
      requests = requests.filter((request) => String(request.place || "").toLowerCase().includes(place));
    }

    if (req.query.hospitalId) {
      requests = requests.filter(
        (request) => String(request.hospital_id ?? request.hospitalId ?? "") === String(req.query.hospitalId),
      );
    }

    requests.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
    res.json({ requests: requests.map(serializeRequest) });
  } catch (error) {
    console.error("request listing failed:", error);
    res.status(500).json({ error: "Internal server error" });
  }
});

app.post("/api/requests", (req, res) => {
  try {
    const { type, place, priority, tag, requestedMinutes, hospitalId, contact, hospitalName } = req.body || {};

    if (!type || !place) {
      return res.status(400).json({ error: "Missing request fields" });
    }

    const hospital = hospitalId ? findUserById(hospitalId) : null;

    const timestamp = new Date().toISOString();
    const request = {
      id: uuid(),
      type: String(type).trim(),
      place: String(place).trim(),
      priority: String(priority || tag || "Urgent").trim(),
      requested_minutes: Number(requestedMinutes || 0),
      status: "open",
      hospital_id: hospitalId || null,
      hospital_name: hospital ? hospital.hospital_name || hospital.hospitalName || hospital.name : hospitalName || null,
      hospital_location: hospital ? hospital.location || "" : "",
      contact: hospital ? hospital.contact || contact || "" : contact || "",
      created_at: timestamp,
      updated_at: timestamp,
    };

    store.requests.unshift(request);
    const notifications = notifyEligibleDonors(request);
    persist();

    return res.json({ request: serializeRequest(request), notificationsSent: notifications.length });
  } catch (error) {
    console.error("request creation failed:", error);
    return res.status(500).json({ error: "Internal server error" });
  }
});

app.put("/api/requests/:id", (req, res) => {
  try {
    const { id } = req.params || {};
    const { type, place, priority, tag, requestedMinutes, status, contact } = req.body || {};

    if (!id) {
      return res.status(400).json({ error: "Missing request id" });
    }

    const existing = findRequestById(id);
    if (!existing) {
      return res.status(404).json({ error: "Request not found" });
    }

    if (type !== undefined) existing.type = String(type).trim();
    if (place !== undefined) existing.place = String(place).trim();
    if (priority !== undefined) existing.priority = String(priority).trim();
    if (tag !== undefined && priority === undefined) existing.priority = String(tag).trim();
    if (requestedMinutes !== undefined) existing.requested_minutes = Number(requestedMinutes);
    if (contact !== undefined) existing.contact = String(contact).trim();

    if (status !== undefined) {
      const normalized = String(status).toLowerCase();
      const allowed = ["open", "fulfilled", "cancelled"];
      if (!allowed.includes(normalized)) {
        return res.status(400).json({ error: "Invalid status" });
      }
      existing.status = normalized;
    }

    existing.updated_at = new Date().toISOString();
    persist();

    return res.json({ request: serializeRequest(existing) });
  } catch (error) {
    console.error("request update failed:", error);
    return res.status(500).json({ error: "Internal server error" });
  }
});

app.get("/api/matches", (req, res) => {
  try {
    const donorId = req.query.donorId || req.query.userId;
    if (!donorId) {
      return res.status(400).json({ error: "Missing donorId" });
    }

    const donor = findUserById(donorId);
    if (!donor || donor.role !== "donor") {
      return res.status(404).json({ error: "Donor not found" });
    }

    const matches = store.requests
      .filter((request) => String(request.status || "open").toLowerCase() === "open")
      .map((request) => ({ request, matchScore: calculateMatchScore(donor, request) }))
      .filter((entry) => entry.matchScore >= 55)
      .sort((a, b) => b.matchScore - a.matchScore)
      .map(({ request, matchScore }) => ({
        id: request.id,
        type: request.type,
        place: request.place,
        priority: request.priority || request.tag || "Urgent",
        requestedMinutes: request.requested_minutes ?? request.requestedMinutes ?? 0,
        hospitalName: request.hospital_name ?? request.hospitalName ?? null,
        hospitalLocation: request.hospital_location ?? request.hospitalLocation ?? "",
        matchScore,
      }));

    return res.json({ donorId, matches });
  } catch (error) {
    console.error("match lookup failed:", error);
    return res.status(500).json({ error: "Internal server error" });
  }
});

app.get("/api/notifications", (req, res) => {
  try {
    const userId = req.query.userId || req.query.donorId;
    let notifications = [...store.notifications];

    if (userId) {
      notifications = notifications.filter(
        (notification) => String(notification.donor_id ?? notification.donorId ?? "") === String(userId),
      );
    }

    if (req.query.status) {
      notifications = notifications.filter((notification) => notification.status === String(req.query.status));
    }

    notifications.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
    return res.json({ notifications: notifications.map(serializeNotification) });
  } catch (error) {
    console.error("notification lookup failed:", error);
    return res.status(500).json({ error: "Internal server error" });
  }
});

app.put("/api/notifications/:id/read", (req, res) => {
  try {
    const id = req.params.id;
    const row = store.notifications.find((notification) => String(notification.id) === String(id));
    if (!row) return res.status(404).json({ error: "Notification not found" });

    const readAt = new Date().toISOString();
    row.status = "read";
    row.read_at = readAt;
    persist();

    return res.json({ notification: { ...row, status: "read", read_at: readAt } });
  } catch (error) {
    console.error("notification update failed:", error);
    return res.status(500).json({ error: "Internal server error" });
  }
});

app.get("/api/admin/users", (req, res) => {
  try {
    const key = req.query.key || req.headers["x-admin-key"];
    if (key !== ADMIN_KEY) {
      return res.status(401).json({ error: "unauthorized" });
    }

    const users = [...store.users].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
    res.json({ users: users.map((user) => safeUser(user)) });
  } catch (error) {
    console.error("admin lookup failed:", error);
    res.status(500).json({ error: "Internal server error" });
  }
});

app.post("/api/admin/verify-user", (req, res) => {
  try {
    const { userId, verify } = req.body || {};
    const key = req.body.key || req.headers["x-admin-key"];

    if (key !== ADMIN_KEY) {
      return res.status(401).json({ error: "unauthorized" });
    }

    if (!userId) {
      return res.status(400).json({ error: "missing userId" });
    }

    const user = findUserById(userId);
    if (!user) {
      return res.status(404).json({ error: "user not found" });
    }

    user.verified = verify ? 1 : 0;
    user.updated_at = new Date().toISOString();
    persist();

    return res.json({ user: safeUser(user) });
  } catch (error) {
    console.error("admin verify failed:", error);
    return res.status(500).json({ error: "Internal server error" });
  }
});

app.use((req, res) => {
  res.status(404).send("Not found");
});

app.listen(PORT, () => console.log(`LifeLink backend running on port ${PORT}`));
