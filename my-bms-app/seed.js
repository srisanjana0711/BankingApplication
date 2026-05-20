import fs from "node:fs";
import axios from "axios";

const env = Object.fromEntries(
  fs.readFileSync(".env", "utf8")
    .split(/\r?\n/)
    .filter(line => line && !line.trim().startsWith("#") && line.includes("="))
    .map(line => {
      const index = line.indexOf("=");
      return [line.slice(0, index).trim(), line.slice(index + 1).trim()];
    })
);

const apiKey = env.VITE_PRIVATE_API_KEY;
const projectId = env.VITE_PRIVATE_PROJECT_ID;
const bankId = env.VITE_BANK_ID || "SRI001";
const bankName = env.VITE_BANK_NAME || "Sri Bank";
const ifscCode = env.VITE_IFSC_CODE || "SRIC0001";
const baseUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents`;

const toValue = (value) => {
  if (value === null || value === undefined) return { nullValue: null };
  if (value instanceof Date) return { timestampValue: value.toISOString() };
  if (typeof value === "boolean") return { booleanValue: value };
  if (typeof value === "number") return Number.isInteger(value) ? { integerValue: String(value) } : { doubleValue: value };
  return { stringValue: String(value) };
};

const fields = (data) => Object.fromEntries(Object.entries(data).map(([key, value]) => [key, toValue(value)]));

const signIn = async () => {
  const email = process.env.SEED_EMAIL;
  const password = process.env.SEED_PASSWORD;

  if (!email || !password) {
    throw new Error("Set SEED_EMAIL and SEED_PASSWORD before running seed.js.");
  }

  const { data } = await axios.post(
    `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${apiKey}`,
    { email, password, returnSecureToken: true }
  );
  return data.idToken;
};

const putDoc = async (collection, id, data, token) => {
  await axios.patch(`${baseUrl}/${collection}/${id}`, { fields: fields(data) }, {
    headers: { Authorization: `Bearer ${token}` },
  });
  console.log(`Upserted ${collection}/${id}`);
};

const run = async () => {
  const token = await signIn();
  const now = new Date();

  await putDoc("rbiRules", "current", {
    bankId,
    dailyTransferLimitPaise: 20000000,
    perTransactionLimitPaise: 5000000,
    dailyTransactionCountLimit: 20,
    minKycStatusForTransfer: "approved",
    coolingPeriodHoursForNewUser: 24,
    impsEnabled: true,
    neftEnabled: true,
    updatedAt: now,
  }, token);

  await putDoc("users", "usr_admin", {
    userId: "usr_admin",
    fullName: "Sri Bank Admin",
    email: process.env.SEED_EMAIL,
    phone: "9999999999",
    role: "admin",
    status: "active",
    kycStatus: "approved",
    createdAt: now,
    updatedAt: now,
  }, token);

  await putDoc("accounts", "acc_sri_001", {
    accountId: "acc_sri_001",
    userId: "usr_admin",
    holderName: "Sri Bank Admin",
    accountNumber: "123456789012",
    accountType: "Savings",
    balance: 500000,
    ifsc: ifscCode,
    status: "active",
    createdAt: now,
    updatedAt: now,
  }, token);

  console.log(`${bankName} REST seed complete.`);
};

run().catch(err => {
  console.error(err.response?.data || err.message);
  process.exit(1);
});
