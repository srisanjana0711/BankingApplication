import axios from "axios";

const PRIVATE_API_KEY = import.meta.env.VITE_PRIVATE_API_KEY;
const PRIVATE_PROJECT_ID = import.meta.env.VITE_PRIVATE_PROJECT_ID;
const HUB_API_KEY = import.meta.env.VITE_HUB_API_KEY;
const HUB_PROJECT_ID = import.meta.env.VITE_HUB_PROJECT_ID;

const BANK_ID = import.meta.env.VITE_BANK_ID || "SRI001";
const BANK_NAME = import.meta.env.VITE_BANK_NAME || "Sri Bank";
const IFSC_CODE = import.meta.env.VITE_IFSC_CODE || "SRIC0001";
const IFSC_PREFIX = IFSC_CODE.slice(0, 4);

const PRIVATE_DB = `https://firestore.googleapis.com/v1/projects/${PRIVATE_PROJECT_ID}/databases/(default)/documents`;
const HUB_DB = `https://firestore.googleapis.com/v1/projects/${HUB_PROJECT_ID}/databases/(default)/documents`;
const PRIVATE_QUERY = `https://firestore.googleapis.com/v1/projects/${PRIVATE_PROJECT_ID}/databases/(default)/documents:runQuery`;
const HUB_QUERY = `https://firestore.googleapis.com/v1/projects/${HUB_PROJECT_ID}/databases/(default)/documents:runQuery`;

const authHeader = (idToken) => ({ Authorization: `Bearer ${idToken}` });

const parseName = (name = "") => name.split("/").pop();

const signUpWithPassword = async (apiKey, email, password) => {
  const { data } = await axios.post(
    `https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${apiKey}`,
    {
      email,
      password,
      returnSecureToken: true,
    }
  );

  return data;
};

const toFirestoreValue = (value) => {
  if (value === null || value === undefined) return { nullValue: null };
  if (value instanceof Date) return { timestampValue: value.toISOString() };
  if (typeof value === "boolean") return { booleanValue: value };
  if (typeof value === "number") {
    return Number.isInteger(value) ? { integerValue: String(value) } : { doubleValue: value };
  }
  if (Array.isArray(value)) {
    return { arrayValue: { values: value.map(toFirestoreValue) } };
  }
  if (typeof value === "object") {
    return { mapValue: { fields: toFirestoreFields(value) } };
  }
  return { stringValue: String(value) };
};

const fromFirestoreValue = (value = {}) => {
  if ("stringValue" in value) return value.stringValue;
  if ("integerValue" in value) return Number(value.integerValue);
  if ("doubleValue" in value) return Number(value.doubleValue);
  if ("booleanValue" in value) return value.booleanValue;
  if ("timestampValue" in value) return value.timestampValue;
  if ("nullValue" in value) return null;
  if ("arrayValue" in value) return (value.arrayValue.values || []).map(fromFirestoreValue);
  if ("mapValue" in value) return fromFirestoreFields(value.mapValue.fields || {});
  return null;
};

const toFirestoreFields = (data) => Object.fromEntries(
  Object.entries(data).filter(([, value]) => value !== undefined).map(([key, value]) => [key, toFirestoreValue(value)])
);

const fromFirestoreFields = (fields) => Object.fromEntries(
  Object.entries(fields).map(([key, value]) => [key, fromFirestoreValue(value)])
);

const normalizeDoc = (doc) => ({
  id: parseName(doc.name),
  path: doc.name,
  createTime: doc.createTime,
  updateTime: doc.updateTime,
  ...fromFirestoreFields(doc.fields || {}),
});

const signInWithPassword = async (apiKey, email, password) => {
  const { data } = await axios.post(
    `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${apiKey}`,
    { email, password, returnSecureToken: true }
  );
  return data;
};

const getCollection = async (baseUrl, collectionName, idToken) => {
  const { data } = await axios.get(`${baseUrl}/${collectionName}`, {
    headers: authHeader(idToken),
  });
  return (data.documents || []).map(normalizeDoc);
};

const createDocument = async (baseUrl, collectionName, data, idToken, documentId) => {
  const url = documentId
    ? `${baseUrl}/${collectionName}/${documentId}`
    : `${baseUrl}/${collectionName}`;
  const method = documentId ? "patch" : "post";
  const { data: result } = await axios[method](url, { fields: toFirestoreFields(data) }, {
    headers: authHeader(idToken),
  });
  return normalizeDoc(result);
};

const updateDocument = async (baseUrl, collectionName, documentId, data, idToken) => {
  const updateMask = Object.keys(data)
    .map((field) => `updateMask.fieldPaths=${encodeURIComponent(field)}`)
    .join("&");
  const { data: result } = await axios.patch(
    `${baseUrl}/${collectionName}/${documentId}?${updateMask}`,
    { fields: toFirestoreFields(data) },
    { headers: authHeader(idToken) }
  );
  return normalizeDoc(result);
};

const runQuery = async (queryUrl, collectionName, filters, idToken) => {
  const structuredQuery = {
    from: [{ collectionId: collectionName }],
    where: filters.length === 1
      ? filters[0]
      : { compositeFilter: { op: "AND", filters } },
  };

  const { data } = await axios.post(queryUrl, { structuredQuery }, {
    headers: authHeader(idToken),
  });
  return data.filter(row => row.document).map(row => normalizeDoc(row.document));
};

const eqFilter = (field, value) => ({
  fieldFilter: {
    field: { fieldPath: field },
    op: "EQUAL",
    value: toFirestoreValue(value),
  },
});

const newId = (prefix) => `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

export const bankIdentity = {
  bankId: BANK_ID,
  bankName: BANK_NAME,
  ifscCode: IFSC_CODE,
  ifscPrefix: IFSC_PREFIX,
};

export const defaultRbiRules = {
  dailyTransferLimitPaise: 20000000,
  perTransactionLimitPaise: 5000000,
  dailyTransactionCountLimit: 20,
  minKycStatusForTransfer: "approved",
  
  impsEnabled: true,
  neftEnabled: true,
};
  export const signup = async ({
  fullName,
  email,
  password,
  phone,
}) => {

  const authUser = await signUpWithPassword(
    PRIVATE_API_KEY,
    email,
    password
  );

  const userDocument = {
    userId: authUser.localId,
    fullName,
    email,
    phone,
    role: "user",
    status: "active",
    kycStatus: "pending",
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  await createDocument(
    PRIVATE_DB,
    "users",
    userDocument,
    authUser.idToken,
    authUser.localId
  );

  return authUser;
};
export const login = async ({ email, password }) => {
  const privateSession = await signInWithPassword(PRIVATE_API_KEY, email, password);

  let hubSession = null;
  try {
    hubSession = await signInWithPassword(
      HUB_API_KEY,
      import.meta.env.VITE_HUB_BANK_EMAIL,
      import.meta.env.VITE_HUB_BANK_PASSWORD
    );
  } catch (err) {
    console.warn("[HUB REST AUTH] Failed:", err.message);
  }

  const users = await runQuery(
    PRIVATE_QUERY,
    "users",
    [eqFilter("email", email)],
    privateSession.idToken
  );




  const profile = users[0] || {
    id: privateSession.localId,
    email,
    fullName: privateSession.displayName || email,
    role:"user",
    kycStatus: "pending",
    status: "active",
  };

  return { privateSession, hubSession, profile };
};

export const loadBankData = async ({ privateToken, hubToken }) => {
  const [accounts, transactions, users, kycDocuments, rbiRules, hubBanks, incoming, outgoing] = await Promise.all([
    getCollection(PRIVATE_DB, "accounts", privateToken).catch(() => []),
    getCollection(PRIVATE_DB, "transactions", privateToken).catch(() => []),
    getCollection(PRIVATE_DB, "users", privateToken).catch(() => []),
    getCollection(PRIVATE_DB, "kycDocuments", privateToken).catch(() => []),
    getCollection(PRIVATE_DB, "rbiRules", privateToken).catch(() => []),
    hubToken ? getCollection(HUB_DB, "banks", hubToken).catch(() => []) : Promise.resolve([]),
    hubToken ? runQuery(HUB_QUERY, "interbank_transfers", [eqFilter("toBankId", BANK_ID)], hubToken).catch(() => []) : Promise.resolve([]),
    hubToken ? runQuery(HUB_QUERY, "interbank_transfers", [eqFilter("fromBankId", BANK_ID)], hubToken).catch(() => []) : Promise.resolve([]),
  ]);

  return {
    accounts,
    transactions,
    users,
    kycDocuments,
    rbiRules,
    banks: hubBanks.some(bank => bank.bankId === BANK_ID)
      ? hubBanks
      : [{ id: BANK_ID, bankId: BANK_ID, bankName: BANK_NAME, ifscPrefix: IFSC_PREFIX, isActive: true }, ...hubBanks],
    hubTransfers: [...incoming, ...outgoing],
  };
};
export const syncIncomingTransfers = async ({ privateToken, incomingTransfers, transactions, accounts }) => {
  for (const transfer of incomingTransfers) {
    const alreadySynced = transactions.some(t => t.transactionId === transfer.transferId || t.id === transfer.transferId);
    if (alreadySynced) continue;

    const destinationAccount = accounts.find(
      account => String(account.accountNumber) === String(transfer.toAccountId)
    );

    if (!destinationAccount) continue;

    await updateDocument(PRIVATE_DB, "accounts", destinationAccount.id, {
      balance: Number(destinationAccount.balance || 0) + Number(transfer.amount || 0),
      updatedAt: new Date(),
    }, privateToken);

    await createDocument(PRIVATE_DB, "transactions", {
      transactionId: transfer.transferId,
      userId: destinationAccount.userId,
      direction: "credit",
      fromAccountId: transfer.fromAccountId,
      toAccountId: destinationAccount.id,
      toAccountNumber: destinationAccount.accountNumber,
      fromBankId: transfer.fromBankId,
      toBankId: BANK_ID,
      amount: transfer.amount,
      currency: "INR",
      mode: transfer.mode,
      status: "completed",
      createdAt: transfer.createdAt || new Date(),
      completedAt: new Date(),
    }, privateToken, transfer.transferId);
  }
};
export const bootstrapBankDocuments = async ({ privateToken, hubToken }) => {
  await createDocument(PRIVATE_DB, "rbiRules", {
    ...defaultRbiRules,
    bankId: BANK_ID,
    updatedAt: new Date(),
  }, privateToken, "current");

  await createDocument(PRIVATE_DB, "system", {
    bankId: BANK_ID,
    bankName: BANK_NAME,
    ifscCode: IFSC_CODE,
    ifscPrefix: IFSC_PREFIX,
    collectionsInitialized: true,
    lastUpdated: new Date(),
  }, privateToken, "metadata").catch(() => {});

  if (hubToken) {
    await createDocument(HUB_DB, "banks", {
      bankId: BANK_ID,
      bankName: BANK_NAME,
      ifscPrefix: IFSC_PREFIX,
      isActive: true,
      updatedAt: new Date(),
    }, hubToken, BANK_ID);
  }
};

export const initializeCollections = async ({ privateToken, hubToken }) => {
  try {
    const metadata = await runQuery(
      PRIVATE_QUERY,
      "system",
      [eqFilter("bankId", BANK_ID)],
      privateToken
    ).catch(() => []);

    if (metadata.length === 0) {
      await createDocument(PRIVATE_DB, "system", {
        bankId: BANK_ID,
        bankName: BANK_NAME,
        ifscCode: IFSC_CODE,
        ifscPrefix: IFSC_PREFIX,
        collectionsInitialized: true,
        lastUpdated: new Date(),
      }, privateToken, "metadata");
    }

    const rbiRulesDoc = await runQuery(
      PRIVATE_QUERY,
      "rbiRules",
      [eqFilter("bankId", BANK_ID)],
      privateToken
    ).catch(() => []);

    if (rbiRulesDoc.length === 0) {
      await createDocument(PRIVATE_DB, "rbiRules", {
        ...defaultRbiRules,
        bankId: BANK_ID,
        updatedAt: new Date(),
      }, privateToken, "current");
    }
  } catch (err) {
    console.warn("[COLLECTIONS INIT]", err.message);
  }
};

export const addUser = async ({ privateToken, user }) => {
  const userId = user.userId || newId("usr");
  const document = {
    userId,
    fullName: user.fullName,
    email: user.email,
    phone: user.phone,
    role: user.role,
    status: "active",
    kycStatus: "pending",
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  return createDocument(PRIVATE_DB, "users", document, privateToken, userId);
};

export const addAccount = async ({ privateToken, account }) => {
  const accountId = account.accountId || newId("acc");
  return createDocument(PRIVATE_DB, "accounts", {
    accountId,
    userId: account.userId,
    holderName: account.holderName,
    accountNumber: account.accountNumber,
    accountType: account.accountType,
    balance: Number(account.openingBalancePaise || 0),
    ifsc: IFSC_CODE,
    status: "active",
    createdAt: new Date(),
    updatedAt: new Date(),
  }, privateToken, accountId);
};

export const addKycDocument = async ({ privateToken, document }) => {
  const documentId = document.documentId || newId("kyc");
  return createDocument(PRIVATE_DB, "kycDocuments", {
    documentId,
    userId: document.userId,
    documentType: document.documentType,
    documentNumber: document.documentNumber,
    fileName: document.fileName,
    fileUrl: document.fileUrl,
    status: "pending",
    remarks: "",
    uploadedAt: new Date(),
    reviewedAt: null,
  }, privateToken, documentId);
};

export const submitKycDocument = async ({ privateToken, userId, documentType, documentNumber, fileUrl }) => {
  const documentId = newId("kyc");
  return createDocument(PRIVATE_DB, "kycDocuments", {
    documentId,
    userId,
    documentType,
    documentNumber,
    fileName: `${documentType}_${userId}_${Date.now()}`,
    fileUrl,
    status: "pending",
    remarks: "",
    uploadedAt: new Date(),
    reviewedAt: null,
  }, privateToken, documentId);
};

export const updateKycStatus = async ({ privateToken, documentId, status, remarks, reviewerId }) => {
  const updatedDoc = await updateDocument(PRIVATE_DB, "kycDocuments", documentId, {
    status,
    remarks,
    reviewerId,
    reviewedAt: new Date(),
  }, privateToken);

  if (updatedDoc.userId && status === "approved") {
    const user = await runQuery(
      PRIVATE_QUERY,
      "users",
      [eqFilter("userId", updatedDoc.userId)],
      privateToken
    ).catch(() => []);

    if (user.length > 0) {
      await updateDocument(PRIVATE_DB, "users", updatedDoc.userId, {
        kycStatus: status,
        updatedAt: new Date(),
      }, privateToken).catch(() => {});

      const existingAccount = await runQuery(
        PRIVATE_QUERY,
        "accounts",
        [eqFilter("userId", updatedDoc.userId)],
        privateToken
      ).catch(() => []);

      if (existingAccount.length === 0) {
        const accountId = newId("acc");
        const accountCreatedTime = new Date();
        await createDocument(PRIVATE_DB, "accounts", {
          accountId,
          userId: updatedDoc.userId,
          holderName: user[0].fullName,
          accountNumber: `${IFSC_PREFIX}${accountId.slice(-8)}`,
          accountType: "Savings",
          balance: 0,
          ifsc: IFSC_CODE,
          status: "active",
          createdAt: accountCreatedTime,
          updatedAt: accountCreatedTime,
        }, privateToken, accountId);

        await updateDocument(PRIVATE_DB, "users", updatedDoc.userId, {
          accountCreatedAt: accountCreatedTime,
          updatedAt: new Date(),
        }, privateToken).catch(() => {});
      }
    }
  } else if (updatedDoc.userId && (status === "rejected" || status === "pending")) {
    await updateDocument(PRIVATE_DB, "users", updatedDoc.userId, {
      kycStatus: status,
      updatedAt: new Date(),
    }, privateToken).catch(() => {});
  }

  return updatedDoc;
};

export const updateRbiRules = async ({ privateToken, rules }) => updateDocument(
  PRIVATE_DB,
  "rbiRules",
  "current",
  { ...rules, updatedAt: new Date() },
  privateToken
);

export const createAccountAfterKycApproval = async ({ privateToken, userId, holderName }) => {
  const accountId = newId("acc");
  return createDocument(PRIVATE_DB, "accounts", {
    accountId,
    userId,
    holderName,
    accountNumber: `${IFSC_PREFIX}${accountId.slice(-8)}`,
    accountType: "Savings",
    balance: 0,
    ifsc: IFSC_CODE,
    status: "active",
    createdAt: new Date(),
    updatedAt: new Date(),
  }, privateToken, accountId);
};

const money = (paise = 0) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(Number(paise) / 100);

export const validateTransferEligibility = async ({ privateToken, accounts, transactions, rules, transfer, sourceAccountId, userId }) => {
  const errors = [];

  const user = await runQuery(
    PRIVATE_QUERY,
    "users",
    [eqFilter("userId", userId)],
    privateToken
  ).catch(() => []);

  if (user.length === 0) {
    errors.push("User profile not found.");
    return errors;
  }

  const userProfile = user[0];

  if (userProfile.kycStatus !== "approved") {
    errors.push(`KYC approval required. Current status: ${userProfile.kycStatus}`);
  }

  if (userProfile.accountCreatedAt) {
    const accountCreationTime = new Date(userProfile.accountCreatedAt).getTime();
    const coolingPeriodMs = (Number(rules.coolingPeriodHoursForNewUser || defaultRbiRules.coolingPeriodHoursForNewUser) * 60 * 60 * 1000);
    const cooldownExpires = accountCreationTime + coolingPeriodMs;
    const hoursRemaining = Math.max(0, Math.ceil((cooldownExpires - Date.now()) / (60 * 60 * 1000)));

    if (Date.now() < cooldownExpires) {
      errors.push(`New account cooling period active. Please wait ${hoursRemaining}h ${Math.ceil((cooldownExpires - Date.now()) % (60 * 60 * 1000) / (60 * 1000))}m before transferring.`);
    }
  }

  const amount = Number(transfer.amountPaise);
  if (amount <= 0) {
    errors.push("Enter a valid amount.");
  }

  const source = accounts.find(account => account.id === sourceAccountId || account.accountId === sourceAccountId);
  if (!source) {
    errors.push("Source account not found.");
  } else if (source.status !== "active") {
    errors.push("Source account is not active.");
  } else if (Number(source.balance || 0) < amount) {
    errors.push("Insufficient balance.");
  }

  if (amount > Number(rules.perTransactionLimitPaise || defaultRbiRules.perTransactionLimitPaise)) {
    errors.push(`Amount exceeds RBI per-transaction limit of ${money(rules.perTransactionLimitPaise || defaultRbiRules.perTransactionLimitPaise)}.`);
  }

  const today = new Date().toISOString().slice(0, 10);
  const todaysDebits = transactions.filter(txn =>
    (txn.fromAccountId === sourceAccountId || txn.accountId === sourceAccountId) &&
    txn.direction !== "credit" &&
    String(txn.createdAt || "").slice(0, 10) === today
  );

  if (todaysDebits.length >= Number(rules.dailyTransactionCountLimit || defaultRbiRules.dailyTransactionCountLimit)) {
    errors.push(`Daily transaction count limit (${rules.dailyTransactionCountLimit}) reached.`);
  }

  const todaysAmount = todaysDebits.reduce((sum, txn) => sum + Number(txn.amount || 0), 0);
  if (todaysAmount + amount > Number(rules.dailyTransferLimitPaise || defaultRbiRules.dailyTransferLimitPaise)) {
    errors.push(`Daily transfer limit exceeded. Available today: ${money(Number(rules.dailyTransferLimitPaise || defaultRbiRules.dailyTransferLimitPaise) - todaysAmount)}.`);
  }

  const mode = transfer.mode || "imps";
  if (mode === "imps" && !rules.impsEnabled) {
    errors.push("IMPS transfers are currently disabled.");
  }
  if (mode === "neft" && !rules.neftEnabled) {
    errors.push("NEFT transfers are currently disabled.");
  }

  return errors;
};

export const initiateTransfer = async ({ privateToken, hubToken, accounts, transactions, rules, transfer }) => {
  const amount = Number(transfer.amountPaise);
  const source = accounts.find(account => account.id === transfer.fromAccountId || account.accountId === transfer.fromAccountId);
  const destinationIsSameBank = transfer.toBankId === BANK_ID;

  if (!source) throw new Error("Source account not found.");
  if (source.status !== "active") throw new Error("Source account is not active.");
  if (amount <= 0) throw new Error("Enter a valid amount.");
  if (Number(source.balance || 0) < amount) throw new Error("Insufficient balance.");
  if (amount > Number(rules.perTransactionLimitPaise || defaultRbiRules.perTransactionLimitPaise)) {
    throw new Error("Amount exceeds RBI per-transaction limit.");
  }

  const today = new Date().toISOString().slice(0, 10);
  const todaysDebits = transactions.filter(txn =>
    (txn.fromAccountId === transfer.fromAccountId || txn.accountId === transfer.fromAccountId) &&
    txn.direction !== "credit" &&
    String(txn.createdAt || "").slice(0, 10) === today
  );

  if (todaysDebits.length >= Number(rules.dailyTransactionCountLimit || defaultRbiRules.dailyTransactionCountLimit)) {
    throw new Error("Daily transaction count limit reached.");
  }

  const todaysAmount = todaysDebits.reduce((sum, txn) => sum + Number(txn.amount || 0), 0);
  if (todaysAmount + amount > Number(rules.dailyTransferLimitPaise || defaultRbiRules.dailyTransferLimitPaise)) {
    throw new Error("Daily transfer amount limit reached.");
  }

  const transferId = newId("txn");
  const recipient = destinationIsSameBank
    ? accounts.find(account => String(account.accountNumber) === String(transfer.toAccountNumber))
    : null;

  if (destinationIsSameBank && !recipient) throw new Error("Recipient account not found in Sri Bank.");
  if (destinationIsSameBank && recipient.id === source.id) throw new Error("Source and destination must be different.");

  await updateDocument(PRIVATE_DB, "accounts", source.id, {
    balance: Number(source.balance || 0) - amount,
    updatedAt: new Date(),
  }, privateToken);

  if (destinationIsSameBank) {
    await updateDocument(PRIVATE_DB, "accounts", recipient.id, {
      balance: Number(recipient.balance || 0) + amount,
      updatedAt: new Date(),
    }, privateToken);
  }

  await createDocument(PRIVATE_DB, "transactions", {
    transactionId: transferId,
      userId: source.userId,
    direction: destinationIsSameBank ? "internal" : "debit",
    fromAccountId: source.id,
    toAccountId: destinationIsSameBank ? recipient.id : transfer.toAccountNumber,
    toAccountNumber: transfer.toAccountNumber,
    fromBankId: BANK_ID,
    toBankId: transfer.toBankId,
    amount,
    currency: "INR",
    mode: transfer.mode,
    status: destinationIsSameBank ? "completed" : "pending",
    createdAt: new Date(),
    completedAt: destinationIsSameBank ? new Date() : null,
  }, privateToken, transferId);

  if (!destinationIsSameBank && hubToken) {
    await createDocument(HUB_DB, "interbank_transfers", {
      transferId,
      fromBankId: BANK_ID,
      toBankId: transfer.toBankId,
      fromAccountId: source.id,
      toAccountId: transfer.toAccountNumber,
      amount,
      currency: "INR",
      mode: transfer.mode,
      status: "pending",
      createdAt: new Date(),
      completedAt: null,
      failureReason: null,
    }, hubToken, transferId);
  }

  return transferId;
};
export const settleInterbankTransfer = async ({ privateToken, transactionId, transactions, accounts }) => {
  const txn = transactions.find(t => t.id === transactionId);
  if (!txn) throw new Error("Transaction not found.");

  const destinationAccount = accounts.find(
    account => String(account.accountNumber) === String(txn.toAccountNumber)
  );

  if (!destinationAccount) throw new Error("Destination account not found for settlement.");

  // Credit the destination account
  await updateDocument(PRIVATE_DB, "accounts", destinationAccount.id, {
    balance: Number(destinationAccount.balance || 0) + Number(txn.amount || 0),
    updatedAt: new Date(),
  }, privateToken);

  // Mark transaction as completed
  await updateDocument(PRIVATE_DB, "transactions", transactionId, {
    status: "completed",
    completedAt: new Date(),
  }, privateToken);

  return transactionId;
};