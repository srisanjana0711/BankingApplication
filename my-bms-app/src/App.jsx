import { useMemo, useState, useRef } from "react";
import {
  addAccount,
  addKycDocument,
  addUser,
  bankIdentity,
  bootstrapBankDocuments,
  defaultRbiRules,
  initiateTransfer,
  loadBankData,
  login,
  settleInterbankTransfer,
  signup,
  syncIncomingTransfers,
  updateKycStatus,
  updateRbiRules,
} from "./api";

const money = (paise = 0) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(Number(paise) / 100);

const shortMoney = (paise = 0) => {
  const rupees = Number(paise) / 100;
  if (rupees >= 100000) return `Rs ${(rupees / 100000).toFixed(1)}L`;
  if (rupees >= 1000) return `Rs ${(rupees / 1000).toFixed(1)}K`;
  return `Rs ${rupees.toFixed(0)}`;
};

const asDate = (value) => {
  if (!value) return new Date();
  if (value instanceof Date) return value;
  return new Date(value);
};

const timeAgo = (value) => {
  const date = asDate(value);
  const diff = Math.max(1, Math.floor((Date.now() - date.getTime()) / 1000));
  if (diff < 60) return "just now";
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return `${Math.floor(diff / 86400)}d ago`;
};

const emptyUser = { fullName: "", email: "", phone: "", role: "user" };
const emptyAccount = { userId: "", holderName: "", accountNumber: "", accountType: "Savings", openingBalancePaise: "" };
const emptyKyc = { userId: "", documentType: "PAN", documentNumber: "", fileName: "", fileUrl: "" };
const emptyTransfer = { fromAccountId: "", toBankId: bankIdentity.bankId, toAccountNumber: "", amountRupees: "", mode: "imps" };

const StatusBadge = ({ status }) => {
  const styles = {
    active: ["#e3f2fd", "#1565c0"],
    pending: ["#fff8e1", "#f57f17"],
    approved: ["#e8f5e9", "#2e7d32"],
    completed: ["#e8f5e9", "#2e7d32"],
    rejected: ["#fce4ec", "#c62828"],
    failed: ["#fce4ec", "#c62828"],
    internal: ["#ede7f6", "#5e35b1"],
  };
  const [bg, color] = styles[status] || styles.pending;
  return (
    <span style={{ background: bg, color, fontSize: 11, fontWeight: 700, padding: "3px 9px", borderRadius: 999, textTransform: "uppercase" }}>
      {status || "pending"}
    </span>
  );
};

const Panel = ({ title, subtitle, action, children }) => (
  <section style={{ background: "#111827", border: "1px solid #1e2a42", borderRadius: 8, overflow: "hidden" }}>
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "18px 20px", borderBottom: "1px solid #1e2a42" }}>
      <div>
        <h2 style={{ color: "#f0f4ff", fontSize: 15, margin: 0 }}>{title}</h2>
        {subtitle && <p style={{ color: "#6b7cb3", fontSize: 12, margin: "5px 0 0" }}>{subtitle}</p>}
      </div>
      {action}
    </div>
    <div style={{ padding: 20 }}>{children}</div>
  </section>
);

const Field = ({ label, children }) => (
  <label style={{ display: "block" }}>
    <span style={{ display: "block", color: "#6b7cb3", fontSize: 11, fontWeight: 700, textTransform: "uppercase", marginBottom: 7 }}>{label}</span>
    {children}
  </label>
);

const inputStyle = {
  width: "100%",
  boxSizing: "border-box",
  background: "#0d1525",
  border: "1px solid #1e2a42",
  borderRadius: 7,
  color: "#c8d4f0",
  fontSize: 13,
  padding: "10px 12px",
  outline: "none",
};

const Button = ({ children, variant = "primary", ...props }) => {
  const primary = variant === "primary";
  return (
    <button
      {...props}
      style={{
        border: primary ? "none" : "1px solid #2d3d5a",
        background: props.disabled ? "#1e2a42" : primary ? "#3b82f6" : "#0d1525",
        color: props.disabled ? "#4b5c7a" : primary ? "#fff" : "#c8d4f0",
        borderRadius: 7,
        padding: "10px 14px",
        fontSize: 13,
        fontWeight: 700,
        cursor: props.disabled ? "not-allowed" : "pointer",
        ...props.style,
      }}
    >
      {children}
    </button>
  );
};

const Sidebar = ({ page, setPage, profile, logout }) => {
  const isAdmin = profile?.role === "admin";
  const isKycApproved = profile?.kycStatus === "approved";
  const nav = [
    ["dashboard", "Dashboard"],
    ["accounts", "Accounts"],
    ["transfer", "Transfer"],
    ["transactions", "Transactions"],
    ...(isAdmin ? [["network", "Network"]] : []),
    ...(!isAdmin && !isKycApproved ? [["kycSubmit", "Submit KYC"]] : []),
    ...(isAdmin ? [["users", "Users"], ["kyc", "KYC Review"], ["rules", "RBI Rules"]] : []),
  ];

  return (
    <aside style={{ width: 232, minHeight: "100vh", background: "#0a0f1e", display: "flex", flexDirection: "column", flexShrink: 0 }}>
      <div style={{ padding: "26px 22px 20px" }}>
        <div style={{ color: "#fff", fontSize: 16, fontWeight: 800 }}>{bankIdentity.bankName}</div>
        <div style={{ color: "#6b7cb3", fontSize: 11, marginTop: 4 }}>{bankIdentity.bankId} | {bankIdentity.ifscCode}</div>
      </div>
      <div style={{ padding: "0 12px", flex: 1 }}>
        {nav.map(([id, label]) => (
          <button
            key={id}
            onClick={() => setPage(id)}
            style={{
              width: "100%",
              textAlign: "left",
              padding: "10px 12px",
              borderRadius: 7,
              border: "none",
              marginBottom: 4,
              background: page === id ? "rgba(59,130,246,0.15)" : "transparent",
              color: page === id ? "#60a5fa" : "#8b9cc8",
              cursor: "pointer",
              fontWeight: 650,
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <div style={{ padding: 16 }}>
        <div style={{ border: "1px solid #1e2a42", borderRadius: 8, padding: 12, marginBottom: 12 }}>
          <div style={{ color: "#c8d4f0", fontSize: 12, fontWeight: 700 }}>{profile?.fullName || profile?.email}</div>
          <div style={{ color: "#6b7cb3", fontSize: 11, marginTop: 4 }}>{profile?.role}</div>
        </div>
        <Button variant="secondary" onClick={logout} style={{ width: "100%", padding: "10px 12px", fontSize: 12 }}>
          Logout
        </Button>
      </div>
    </aside>
  );
};

const Dashboard = ({ accounts, transactions, kycDocuments, users, rules }) => {
  const totalBalance = accounts.reduce((sum, account) => sum + Number(account.balance || 0), 0);
  const pendingKyc = kycDocuments.filter(doc => doc.status === "pending").length;
  const pendingTransfers = transactions.filter(txn => txn.status === "pending").length;
  const approvedUsers = users.filter(user => user.kycStatus === "approved").length;

  const stats = [
    ["Total Portfolio", shortMoney(totalBalance), `${accounts.length} accounts`],
    ["Pending KYC", pendingKyc, "Documents awaiting admin review"],
    ["Pending Transfers", pendingTransfers, "Hub or internal settlement"],
    ["Approved Users", approvedUsers, `${users.length} user profiles`],
  ];

  return (
    <div style={{ display: "grid", gap: 18 }}>
      <div>
        <h1 style={{ color: "#f0f4ff", fontSize: 24, margin: 0 }}>Bank Operations</h1>
        <p style={{ color: "#6b7cb3", margin: "6px 0 0" }}>REST API console for accounts, KYC, RBI controls, and transfer routing.</p>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 14 }}>
        {stats.map(([label, value, sub]) => (
          <div key={label} style={{ background: "#111827", border: "1px solid #1e2a42", borderRadius: 8, padding: 18 }}>
            <div style={{ color: "#6b7cb3", fontSize: 11, fontWeight: 800, textTransform: "uppercase" }}>{label}</div>
            <div style={{ color: "#f0f4ff", fontSize: 24, fontWeight: 800, marginTop: 8 }}>{value}</div>
            <div style={{ color: "#60a5fa", fontSize: 12, marginTop: 5 }}>{sub}</div>
          </div>
        ))}
      </div>
      <Panel title="RBI Control Snapshot" subtitle="Applied before every REST transfer request.">
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 14 }}>
          <RuleMetric label="Daily limit" value={money(rules.dailyTransferLimitPaise)} />
          <RuleMetric label="Per transaction" value={money(rules.perTransactionLimitPaise)} />
          <RuleMetric label="Daily count" value={`${rules.dailyTransactionCountLimit} transfers`} />
        </div>
      </Panel>
    </div>
  );
};

const RuleMetric = ({ label, value }) => (
  <div style={{ background: "#0d1525", borderRadius: 7, padding: 14 }}>
    <div style={{ color: "#6b7cb3", fontSize: 11, textTransform: "uppercase", fontWeight: 800 }}>{label}</div>
    <div style={{ color: "#f0f4ff", fontSize: 17, fontWeight: 800, marginTop: 8 }}>{value}</div>
  </div>
);

const Accounts = ({ accounts, users, session, refresh, isAdmin }) => {
  const [form, setForm] = useState(emptyAccount);
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    setSaving(true);
    try {
      await addAccount({ privateToken: session.privateSession.idToken, account: form });
      setForm(emptyAccount);
      await refresh();
    } catch (err) {
      alert(err.response?.data?.error?.message || err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ display: "grid", gap: 18 }}>
      {isAdmin && (
        <Panel title="Create Account Document" subtitle="Adds a document to the private accounts collection through Firestore REST.">
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr auto", gap: 12, alignItems: "end" }}>
            <Field label="User">
              <select style={inputStyle} value={form.userId} onChange={e => setForm({ ...form, userId: e.target.value })}>
                <option value="">Select user</option>
                {users.map(user => <option key={user.id} value={user.id}>{user.fullName}</option>)}
              </select>
            </Field>
            <Field label="Holder"><input style={inputStyle} value={form.holderName} onChange={e => setForm({ ...form, holderName: e.target.value })} /></Field>
            <Field label="Account No"><input style={inputStyle} value={form.accountNumber} onChange={e => setForm({ ...form, accountNumber: e.target.value })} /></Field>
            <Field label="Opening Paise"><input style={inputStyle} type="number" value={form.openingBalancePaise} onChange={e => setForm({ ...form, openingBalancePaise: e.target.value })} /></Field>
            <Button disabled={saving || !form.holderName || !form.accountNumber} onClick={submit}>Add</Button>
          </div>
        </Panel>
      )}
      <Panel title="Accounts" subtitle="Private collection: accounts">
        <DataTable
          columns={["Holder", "Account Number", "Type", "Balance", "Status"]}
          rows={accounts.map(account => [
            account.holderName,
            account.accountNumber,
            account.accountType,
            money(account.balance),
            <StatusBadge key={account.id} status={account.status} />,
          ])}
        />
      </Panel>
    </div>
  );
};

const KycSubmissionForm = ({ profile, session, refresh }) => {
  const [aadharDoc, setAadharDoc] = useState(emptyKyc);
  const [panDoc, setPanDoc] = useState(emptyKyc);
  const [submitting, setSubmitting] = useState(false);
  const [successMessage, setSuccessMessage] = useState("");

  const submitDocument = async (document, setDocument) => {
    setSubmitting(true);
    setSuccessMessage("");
    try {
      await addKycDocument({ privateToken: session.privateSession.idToken, document: { ...document, userId: profile.id } });
      setDocument(emptyKyc);
      setSuccessMessage(`${document.documentType} document submitted successfully!`);
      await refresh();
      setTimeout(() => setSuccessMessage(""), 3000);
    } catch (err) {
      alert(err.response?.data?.error?.message || err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div style={{ display: "grid", gap: 18 }}>
      <div>
        <h1 style={{ color: "#f0f4ff", fontSize: 24, margin: 0 }}>KYC Verification</h1>
        <p style={{ color: "#6b7cb3", margin: "6px 0 0" }}>Submit required documents for account verification.</p>
      </div>
      {successMessage && (
        <div style={{ background: "#e8f5e9", color: "#2e7d32", padding: 12, borderRadius: 7, fontSize: 13 }}>
          {successMessage}
        </div>
      )}
      <Panel title="Aadhaar Document" subtitle="National identity document">
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr auto", gap: 12, alignItems: "end" }}>
          <Field label="Aadhaar Number">
            <input style={inputStyle} value={aadharDoc.documentNumber} onChange={e => setAadharDoc({ ...aadharDoc, documentNumber: e.target.value, documentType: "Aadhaar" })} placeholder="12-digit Aadhaar number" />
          </Field>
          <Field label="File URL">
            <input style={inputStyle} value={aadharDoc.fileUrl} onChange={e => setAadharDoc({ ...aadharDoc, fileUrl: e.target.value })} placeholder="https://..." />
          </Field>
          <Button disabled={submitting || !aadharDoc.documentNumber} onClick={() => submitDocument(aadharDoc, setAadharDoc)}>Submit</Button>
        </div>
      </Panel>
      <Panel title="PAN Document" subtitle="Permanent Account Number">
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr auto", gap: 12, alignItems: "end" }}>
          <Field label="PAN Number">
            <input style={inputStyle} value={panDoc.documentNumber} onChange={e => setPanDoc({ ...panDoc, documentNumber: e.target.value, documentType: "PAN" })} placeholder="10-character PAN" />
          </Field>
          <Field label="File URL">
            <input style={inputStyle} value={panDoc.fileUrl} onChange={e => setPanDoc({ ...panDoc, fileUrl: e.target.value })} placeholder="https://..." />
          </Field>
          <Button disabled={submitting || !panDoc.documentNumber} onClick={() => submitDocument(panDoc, setPanDoc)}>Submit</Button>
        </div>
      </Panel>
      <Panel title="Verification Status" subtitle="">
        <div style={{ background: "#0d1525", borderRadius: 7, padding: 14 }}>
          <div style={{ color: "#6b7cb3", fontSize: 11, textTransform: "uppercase", fontWeight: 800 }}>Current Status</div>
          <div style={{ color: "#f0f4ff", fontSize: 17, fontWeight: 800, marginTop: 8 }}>
            <StatusBadge status={profile?.kycStatus || "pending"} />
          </div>
          <div style={{ color: "#8b9cc8", fontSize: 12, marginTop: 12 }}>
            {profile?.kycStatus === "pending" && "Waiting for documents to be submitted and verified by admin."}
            {profile?.kycStatus === "approved" && "Your KYC is approved! Your account has been activated. You can start making transfers after 24 hours."}
            {profile?.kycStatus === "rejected" && "Your KYC submission was rejected. Please contact support or resubmit."}
          </div>
        </div>
      </Panel>
    </div>
  );
};

const Users = ({ users, session, refresh }) => {
  const [form, setForm] = useState(emptyUser);
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    setSaving(true);
    try {
      await addUser({ privateToken: session.privateSession.idToken, user: form });
      setForm(emptyUser);
      await refresh();
    } catch (err) {
      alert(err.response?.data?.error?.message || err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ display: "grid", gap: 18 }}>
      <Panel title="Add User Document" subtitle="Creates private users/{userId}. Auth user creation should stay server-side; this profile document is REST-created from the app.">
        <div style={{ display: "grid", gridTemplateColumns: "1.2fr 1.2fr 1fr 0.8fr auto", gap: 12, alignItems: "end" }}>
          <Field label="Full Name"><input style={inputStyle} value={form.fullName} onChange={e => setForm({ ...form, fullName: e.target.value })} /></Field>
          <Field label="Email"><input style={inputStyle} value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} /></Field>
          <Field label="Phone"><input style={inputStyle} value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} /></Field>
          <Field label="Role">
            <select style={inputStyle} value={form.role} onChange={e => setForm({ ...form, role: e.target.value })}>
              <option value="user">User</option>
              <option value="admin">Admin</option>
            </select>
          </Field>
          <Button disabled={saving || !form.fullName || !form.email} onClick={submit}>Add User</Button>
        </div>
      </Panel>
      <Panel title="Users Collection" subtitle="Private collection: users">
        <DataTable
          columns={["Name", "Email", "Role", "KYC", "Status"]}
          rows={users.map(user => [
            user.fullName,
            user.email,
            user.role,
            <StatusBadge key={`${user.id}-kyc`} status={user.kycStatus} />,
            <StatusBadge key={user.id} status={user.status} />,
          ])}
        />
      </Panel>
    </div>
  );
};

const KycReview = ({ users, documents, session, refresh, profile }) => {
  const [form, setForm] = useState(emptyKyc);
  const [remarks, setRemarks] = useState({});

  const upload = async () => {
    try {
      await addKycDocument({ privateToken: session.privateSession.idToken, document: form });
      setForm(emptyKyc);
      await refresh();
    } catch (err) {
      alert(err.response?.data?.error?.message || err.message);
    }
  };

  const review = async (documentId, status) => {
    try {
      await updateKycStatus({
        privateToken: session.privateSession.idToken,
        documentId,
        status,
        remarks: remarks[documentId] || "",
        reviewerId: profile.id,
      });
      await refresh();
    } catch (err) {
      alert(err.response?.data?.error?.message || err.message);
    }
  };

  return (
    <div style={{ display: "grid", gap: 18 }}>
      <Panel title="Register KYC Document" subtitle="Creates private kycDocuments/{documentId}. Use fileUrl for uploaded document location.">
        <div style={{ display: "grid", gridTemplateColumns: "1fr 0.8fr 1fr 1fr auto", gap: 12, alignItems: "end" }}>
          <Field label="User">
            <select style={inputStyle} value={form.userId} onChange={e => setForm({ ...form, userId: e.target.value })}>
              <option value="">Select user</option>
              {users.map(user => <option key={user.id} value={user.id}>{user.fullName}</option>)}
            </select>
          </Field>
          <Field label="Type">
            <select style={inputStyle} value={form.documentType} onChange={e => setForm({ ...form, documentType: e.target.value })}>
              <option>PAN</option><option>Aadhaar</option><option>Passport</option><option>Address Proof</option>
            </select>
          </Field>
          <Field label="Document No"><input style={inputStyle} value={form.documentNumber} onChange={e => setForm({ ...form, documentNumber: e.target.value })} /></Field>
          <Field label="File URL"><input style={inputStyle} value={form.fileUrl} onChange={e => setForm({ ...form, fileUrl: e.target.value })} /></Field>
          <Button disabled={!form.userId || !form.documentNumber} onClick={upload}>Add KYC</Button>
        </div>
      </Panel>
      <Panel title="KYC Approval Queue" subtitle="Admin can mark uploaded KYC documents pending, approved, or rejected.">
        <div style={{ display: "grid", gap: 12 }}>
          {documents.map(doc => (
            <div key={doc.id} style={{ display: "grid", gridTemplateColumns: "1fr 0.8fr 0.8fr 1.2fr auto auto auto", gap: 10, alignItems: "center", borderBottom: "1px solid #1e2a42", paddingBottom: 12 }}>
              <div style={{ color: "#c8d4f0", fontWeight: 700 }}>{users.find(user => user.id === doc.userId)?.fullName || doc.userId}</div>
              <div style={{ color: "#8b9cc8" }}>{doc.documentType}</div>
              <StatusBadge status={doc.status} />
              <input style={inputStyle} placeholder="Remarks" value={remarks[doc.id] || ""} onChange={e => setRemarks({ ...remarks, [doc.id]: e.target.value })} />
              <Button variant="secondary" onClick={() => review(doc.id, "pending")}>Pending</Button>
              <Button onClick={() => review(doc.id, "approved")}>Approve</Button>
              <Button variant="secondary" onClick={() => review(doc.id, "rejected")}>Reject</Button>
            </div>
          ))}
        </div>
      </Panel>
    </div>
  );
};

const Rules = ({ rules, session, refresh }) => {
  const [form, setForm] = useState(rules);

  const setNumber = (field, value) => setForm({ ...form, [field]: Number(value) });

  const save = async () => {
    try {
      await updateRbiRules({ privateToken: session.privateSession.idToken, rules: form });
      await refresh();
      alert("RBI rules updated.");
    } catch (err) {
      alert(err.response?.data?.error?.message || err.message);
    }
  };

  return (
    <Panel title="RBI Rule Engine" subtitle="Stored at private rbiRules/current and enforced before transfers.">
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 14 }}>
        <Field label="Daily transfer limit, paise"><input style={inputStyle} type="number" value={form.dailyTransferLimitPaise || ""} onChange={e => setNumber("dailyTransferLimitPaise", e.target.value)} /></Field>
        <Field label="Per transfer limit, paise"><input style={inputStyle} type="number" value={form.perTransactionLimitPaise || ""} onChange={e => setNumber("perTransactionLimitPaise", e.target.value)} /></Field>
        <Field label="Transactions per day"><input style={inputStyle} type="number" value={form.dailyTransactionCountLimit || ""} onChange={e => setNumber("dailyTransactionCountLimit", e.target.value)} /></Field>
        <Field label="Minimum KYC">
          <select style={inputStyle} value={form.minKycStatusForTransfer || "approved"} onChange={e => setForm({ ...form, minKycStatusForTransfer: e.target.value })}>
            <option value="approved">Approved</option>
            <option value="pending">Pending allowed</option>
          </select>
        </Field>
        <div style={{ alignSelf: "end" }}><Button onClick={save}>Save Rules</Button></div>
      </div>
    </Panel>
  );
};

const Transfer = ({ accounts, allAccounts, banks, transactions, rules, session, refresh, profile }) => {
  const isAdmin = profile?.role === "admin";

  const [form, setForm] = useState(emptyTransfer);
  const [busy, setBusy] = useState(false);

  if (isAdmin) {
    return (
      <div style={{ display: "grid", gap: 18 }}>
        <div style={{ background: "#ede7f6", color: "#5e35b1", padding: 16, borderRadius: 8, fontSize: 14, fontWeight: 600 }}>
          👮 <strong>Admin Mode</strong> — Transfer functionality is restricted to regular users only. Admins cannot initiate transfers. Use the "Network" section to manage interbank settlements.
        </div>
      </div>
    );
  }

  const amountPaise = Math.round(Number(form.amountRupees || 0) * 100);
  const isKycApproved = profile?.kycStatus === "approved";
  const canTransfer = isKycApproved;

  const submit = async () => {
    setBusy(true);
    try {
      const id = await initiateTransfer({
        privateToken: session.privateSession.idToken,
        hubToken: session.hubSession?.idToken,
        accounts: allAccounts,
        transactions,
        rules,
        transfer: { ...form, amountPaise },
      });
      setForm(emptyTransfer);
      await refresh();
      alert(`Transfer created: ${id}`);
    } catch (err) {
      alert(err.response?.data?.error?.message || err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ display: "grid", gap: 18 }}>
      {!isKycApproved && (
        <div style={{ background: "#fce4ec", color: "#c62828", padding: 14, borderRadius: 7, fontSize: 13 }}>
          ⚠️ <strong>KYC verification required</strong> — Please submit your Aadhaar and PAN documents to enable transfers. Visit the "Submit KYC" section.
        </div>
      )}
      <Panel title="Send Money" subtitle="Transfer funds to any account within Sri Bank or other banks.">
        <div style={{ display: "grid", gridTemplateColumns: "1.2fr 1fr 1fr 0.8fr 0.8fr auto", gap: 12, alignItems: "end" }}>
          <Field label="From Account">
            <select style={inputStyle} value={form.fromAccountId} onChange={e => setForm({ ...form, fromAccountId: e.target.value })}>
              <option value="">Select</option>
              {accounts.map(account => <option key={account.id} value={account.id}>{account.holderName} - {account.accountNumber}</option>)}
            </select>
          </Field>
          <Field label="Destination Bank">
            <select style={inputStyle} value={form.toBankId} onChange={e => setForm({ ...form, toBankId: e.target.value })}>
              {banks
                .filter(bank => bank.isActive !== false)
                .filter((bank, index, self) => index === self.findIndex(b => b.bankId === bank.bankId))
                .map(bank => <option key={bank.bankId} value={bank.bankId}>{bank.bankName}</option>)}
            </select>
          </Field>
          <Field label="To Account No"><input style={inputStyle} value={form.toAccountNumber} onChange={e => setForm({ ...form, toAccountNumber: e.target.value })} /></Field>
          <Field label="Amount"><input style={inputStyle} type="number" value={form.amountRupees} onChange={e => setForm({ ...form, amountRupees: e.target.value })} /></Field>
          <Field label="Mode">
            <select style={inputStyle} value={form.mode} onChange={e => setForm({ ...form, mode: e.target.value })}>
              <option value="imps">IMPS</option>
              <option value="neft">NEFT</option>
            </select>
          </Field>
          <Button disabled={busy || !form.fromAccountId || !form.toAccountNumber || amountPaise <= 0 || !canTransfer} onClick={submit}>
            {!canTransfer ? "Locked" : "Send"}
          </Button>
        </div>
      </Panel>
    </div>
  );
};

const TransactionCard = ({ txn, profile, accounts, allAccounts, session, refresh, bankName }) => {
  const isDebit = txn.direction === "debit" || txn.direction === "internal";

  const getSourceAccount = () => {
    const acc = allAccounts?.find(a => a.id === txn.fromAccountId);
    return acc ? `${acc.holderName} • ${acc.accountNumber}` : txn.fromAccountId;
  };

  const getDestAccount = () => {
    const acc = allAccounts?.find(a => a.id === txn.toAccountId);
    if (acc) return `${acc.holderName} • ${acc.accountNumber}`;
    return txn.toAccountNumber || txn.toAccountId;
  };

  const getBankName = (bankId) => {
    if (bankId === bankName) return bankName;
    return bankId || "Unknown Bank";
  };

  const formatTime = (date) => {
    const d = new Date(date);
    const today = new Date();
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);
    const time = d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
    if (d.toDateString() === today.toDateString()) return `Today, ${time}`;
    if (d.toDateString() === yesterday.toDateString()) return `Yesterday, ${time}`;
    return `${d.toLocaleDateString("en-IN")}, ${time}`;
  };

  return (
    <div style={{
      background: "#111827", border: "1px solid #1e2a42", borderRadius: 10, padding: 16, marginBottom: 12,
      display: "grid", gridTemplateColumns: "1fr auto", gap: 16, alignItems: "center",
    }}>
      <div style={{ display: "grid", gap: 10 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <div style={{ width: 48, height: 48, borderRadius: "50%", background: isDebit ? "#fce4ec" : "#e8f5e9", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 24 }}>
            {isDebit ? "↗️" : "↙️"}
          </div>
          <div>
            <div style={{ color: "#f0f4ff", fontSize: 14, fontWeight: 700, marginBottom: 4 }}>{isDebit ? "Money Sent" : "Money Received"}</div>
            <div style={{ color: "#8b9cc8", fontSize: 12 }}>{isDebit ? `to ${getBankName(txn.toBankId)}` : `from ${getBankName(txn.fromBankId)}`}</div>
          </div>
        </div>
        <div style={{ marginTop: 6, display: "grid", gap: 8 }}>
          <div style={{ fontSize: 11, color: "#6b7cb3" }}><span style={{ fontWeight: 700 }}>FROM:</span> {isDebit ? getSourceAccount() : getDestAccount()}</div>
          <div style={{ fontSize: 11, color: "#6b7cb3" }}><span style={{ fontWeight: 700 }}>TO:</span> {isDebit ? getDestAccount() : getSourceAccount()}</div>
          <div style={{ fontSize: 11, color: "#8b9cc8", marginTop: 4 }}>{formatTime(txn.createdAt)} • {String(txn.mode || "").toUpperCase()} • {txn.transactionId || txn.id}</div>
        </div>
      </div>
      <div style={{ textAlign: "right", display: "flex", flexDirection: "column", gap: 8, alignItems: "flex-end" }}>
        <div style={{ fontSize: 18, fontWeight: 800, color: isDebit ? "#ef5350" : "#66bb6a" }}>
          {isDebit ? "-" : "+"}₹{(Number(txn.amount || 0) / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <StatusBadge status={txn.status} />
          {profile?.role === "admin" && txn.status === "pending" && (
            <Button
              onClick={async () => {
                try {
                  await settleInterbankTransfer({
                    privateToken: session.privateSession.idToken,
                    transactionId: txn.id,
                    transactions: [txn],
                    accounts: allAccounts || accounts,
                  });
                  alert("Transfer settled");
                  await refresh();
                } catch (err) {
                  alert(err.message);
                }
              }}
              style={{ padding: "6px 10px", fontSize: 12 }}
            >
              Settle
            </Button>
          )}
        </div>
      </div>
    </div>
  );
};

const Transactions = ({ transactions, session, refresh, profile, accounts, allAccounts }) => {
  const sortedTransactions = [...transactions].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

  const groupedByDate = sortedTransactions.reduce((groups, txn) => {
    const dateKey = new Date(txn.createdAt).toLocaleDateString("en-IN");
    if (!groups[dateKey]) groups[dateKey] = [];
    groups[dateKey].push(txn);
    return groups;
  }, {});

  return (
    <div style={{ display: "grid", gap: 20 }}>
      <div>
        <h1 style={{ color: "#f0f4ff", fontSize: 24, margin: 0 }}>Transaction History</h1>
        <p style={{ color: "#6b7cb3", margin: "6px 0 0" }}>View all your money transfers and receipts</p>
      </div>
      {sortedTransactions.length === 0 ? (
        <div style={{ background: "#111827", border: "1px solid #1e2a42", borderRadius: 10, padding: 40, textAlign: "center" }}>
          <div style={{ fontSize: 48, marginBottom: 12 }}>💰</div>
          <div style={{ color: "#c8d4f0", fontSize: 16, fontWeight: 600 }}>No transactions yet</div>
          <div style={{ color: "#6b7cb3", fontSize: 13, marginTop: 6 }}>Start by sending or receiving money</div>
        </div>
      ) : (
        Object.entries(groupedByDate).map(([dateKey, dayTransactions]) => (
          <div key={dateKey} style={{ display: "grid", gap: 12 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: "#6b7cb3", textTransform: "uppercase", letterSpacing: 0.5 }}>
              {dateKey}
            </div>
            {dayTransactions.map(txn => (
              <TransactionCard
                key={txn.id}
                txn={txn}
                profile={profile}
                accounts={accounts}
                allAccounts={allAccounts}
                session={session}
                refresh={refresh}
                bankName={profile?.bankName}
              />
            ))}
          </div>
        ))
      )}
    </div>
  );
};

const Network = ({ banks, hubTransfers }) => (
  <div style={{ display: "grid", gap: 18 }}>
    <Panel title="Hub Banks" subtitle="Hub collection: banks">
      <DataTable
        columns={["Bank", "ID", "IFSC Prefix", "Status"]}
        rows={banks.map(bank => [bank.bankName, bank.bankId, bank.ifscPrefix, <StatusBadge key={bank.bankId} status={bank.isActive ? "active" : "inactive"} />])}
      />
    </Panel>
    <Panel title="Hub Transfers" subtitle="Incoming and outgoing interbank_transfers queried by REST.">
      <DataTable
        columns={["ID", "From", "To", "Amount", "Status"]}
        rows={hubTransfers.map(txn => [txn.transferId || txn.id, txn.fromBankId, txn.toBankId, money(txn.amount), <StatusBadge key={txn.id} status={txn.status} />])}
      />
    </Panel>
  </div>
);

const DataTable = ({ columns, rows }) => (
  <div style={{ overflowX: "auto" }}>
    <table style={{ width: "100%", borderCollapse: "collapse" }}>
      <thead>
        <tr>
          {columns.map(col => (
            <th key={col} style={{ textAlign: "left", color: "#6b7cb3", fontSize: 11, textTransform: "uppercase", padding: "0 10px 10px" }}>
              {col}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row, idx) => (
          <tr key={idx} style={{ borderTop: "1px solid #1a2235" }}>
            {row.map((cell, cellIdx) => <td key={cellIdx} style={{ color: "#c8d4f0", fontSize: 13, padding: "13px 10px" }}>{cell}</td>)}
          </tr>
        ))}
      </tbody>
    </table>
    {rows.length === 0 && <div style={{ color: "#6b7cb3", textAlign: "center", padding: 20 }}>No records yet.</div>}
  </div>
);

export default function App() {
  const [isSignup, setIsSignup] = useState(false);
  const [page, setPage] = useState("dashboard");
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loginForm, setLoginForm] = useState({ email: "", password: "" });
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState({ accounts: [], transactions: [], users: [], kycDocuments: [], banks: [], hubTransfers: [], rbiRules: [] });
  const [signupForm, setSignupForm] = useState({ fullName: "", phone: "", email: "", password: "" });

  // Ref to prevent concurrent/rapid refresh calls
  const refreshing = useRef(false);

  const logout = () => {
    setSession(null);
    setProfile(null);
    setPage("dashboard");
    setLoginForm({ email: "", password: "" });
    setIsSignup(false);
    setData({ accounts: [], transactions: [], users: [], kycDocuments: [], banks: [], hubTransfers: [], rbiRules: [] });
  };

  const rules = useMemo(() => ({
    ...defaultRbiRules,
    ...(data.rbiRules.find(rule => rule.id === "current") || data.rbiRules[0] || {}),
  }), [data.rbiRules]);

  const isAdmin = profile?.role === "admin";

  // ── Single-load refresh with 3 s cooldown to avoid 429s ──────────────────
  const refresh = async (nextSession = session) => {
    if (!nextSession || refreshing.current) return;
    refreshing.current = true;

    try {
      // ONE load
      const latest = await loadBankData({
        privateToken: nextSession.privateSession.idToken,
        hubToken: nextSession.hubSession?.idToken,
      });

      // Sync incoming interbank transfers in-memory (no second full load)
      await syncIncomingTransfers({
        privateToken: nextSession.privateSession.idToken,
        incomingTransfers: latest.hubTransfers.filter(t => t.toBankId === bankIdentity.bankId),
        transactions: latest.transactions,
        accounts: latest.accounts,
      }).catch(err => console.warn("Sync failed:", err.message));

      const currentProfile = nextSession.profile;
      const adminUser = currentProfile?.role === "admin";

      if (adminUser) {
        setData(latest);
        return;
      }

      // Filter data for normal users
      const filteredAccounts = latest.accounts.filter(a => a.userId === currentProfile.id);
      const filteredTransactions = latest.transactions.filter(txn =>
        filteredAccounts.some(acc => acc.id === txn.fromAccountId || acc.id === txn.toAccountId)
      );
      const filteredKyc = latest.kycDocuments.filter(doc => doc.userId === currentProfile.id);

      setData({
        ...latest,
        allAccounts: latest.accounts,
        accounts: filteredAccounts,
        transactions: filteredTransactions,
        kycDocuments: filteredKyc,
        users: [currentProfile],
      });
    } finally {
      // Unlock after 3 s to prevent rapid re-calls
      setTimeout(() => { refreshing.current = false; }, 3000);
    }
  };

  const handleSignup = async () => {
    try {
      await signup(signupForm);
      alert("Signup successful");
      setIsSignup(false);
    } catch (err) {
      alert(err.response?.data?.error?.message || err.message);
    }
  };

  const handleLogin = async () => {
    setLoading(true);
    try {
      const nextSession = await login(loginForm);
      setSession(nextSession);
      setProfile(nextSession.profile);
      await bootstrapBankDocuments({
        privateToken: nextSession.privateSession.idToken,
        hubToken: nextSession.hubSession?.idToken,
      }).catch(console.warn);
      await refresh(nextSession);
    } catch (err) {
      alert(err.response?.data?.error?.message || err.message);
    } finally {
      setLoading(false);
    }
  };

  if (!session) {
    return (
      <div style={{ minHeight: "100vh", background: "#060d1a", display: "grid", placeItems: "center", fontFamily: "'SF Pro Display', -apple-system, sans-serif" }}>
        <div style={{ width: 420 }}>
          <div style={{ textAlign: "center", marginBottom: 28 }}>
            <h1 style={{ color: "#f0f4ff", margin: 0 }}>{bankIdentity.bankName}</h1>
            <p style={{ color: "#6b7cb3", marginTop: 8 }}>Secure access to bank operations and account management.</p>
          </div>
          <Panel title={isSignup ? "Create your account" : "Sign in to your account"} subtitle="Secure access to Sri Bank dashboard">
            <div style={{ display: "grid", gap: 14 }}>
              {isSignup ? (
                <>
                  <Field label="Full Name">
                    <input style={inputStyle} value={signupForm.fullName} onChange={e => setSignupForm({ ...signupForm, fullName: e.target.value })} placeholder="John Doe" />
                  </Field>
                  <Field label="Phone">
                    <input style={inputStyle} value={signupForm.phone} onChange={e => setSignupForm({ ...signupForm, phone: e.target.value })} placeholder="9876543210" />
                  </Field>
                  <Field label="Email">
                    <input style={inputStyle} type="email" value={signupForm.email} onChange={e => setSignupForm({ ...signupForm, email: e.target.value })} placeholder="john@gmail.com" />
                  </Field>
                  <Field label="Password">
                    <input style={inputStyle} type="password" value={signupForm.password} onChange={e => setSignupForm({ ...signupForm, password: e.target.value })} placeholder="Enter password" />
                  </Field>
                  <Button disabled={!signupForm.fullName || !signupForm.email || !signupForm.password} onClick={handleSignup}>
                    Create Account
                  </Button>
                </>
              ) : (
                <>
                  <Field label="Email">
                    <input style={inputStyle} type="email" value={loginForm.email} onChange={e => setLoginForm({ ...loginForm, email: e.target.value })} placeholder="bank@sri.com" />
                  </Field>
                  <Field label="Password">
                    <input style={inputStyle} type="password" value={loginForm.password} onChange={e => setLoginForm({ ...loginForm, password: e.target.value })} placeholder="Enter password" />
                  </Field>
                  <Button disabled={loading || !loginForm.email || !loginForm.password} onClick={handleLogin}>
                    {loading ? "Signing in..." : "Sign In"}
                  </Button>
                </>
              )}
              <Button variant="secondary" onClick={() => setIsSignup(!isSignup)}>
                {isSignup ? "Back to Login" : "Create Account"}
              </Button>
            </div>
          </Panel>
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: "flex", minHeight: "100vh", background: "#0a1020", fontFamily: "'SF Pro Display', -apple-system, sans-serif" }}>
      <Sidebar page={page} setPage={setPage} profile={profile} logout={logout} />
      <main style={{ flex: 1, padding: "30px 34px", overflowY: "auto" }}>
        {page === "dashboard" && <Dashboard accounts={data.accounts} transactions={data.transactions} kycDocuments={data.kycDocuments} users={data.users} rules={rules} />}
        {page === "accounts" && <Accounts accounts={data.accounts} users={data.users} session={session} refresh={refresh} isAdmin={isAdmin} />}
        {page === "transfer" && <Transfer accounts={data.accounts} allAccounts={data.allAccounts || data.accounts} banks={data.banks} transactions={data.transactions} rules={rules} session={session} refresh={refresh} profile={profile} />}
        {page === "transactions" && (
          <Transactions
            transactions={data.transactions}
            session={session}
            refresh={refresh}
            profile={profile}
            accounts={data.accounts}
            allAccounts={data.allAccounts}
          />
        )}
        {page === "network" && <Network banks={data.banks} hubTransfers={data.hubTransfers} />}
        {page === "kycSubmit" && !isAdmin && <KycSubmissionForm profile={profile} session={session} refresh={refresh} />}
        {page === "users" && isAdmin && <Users users={data.users} session={session} refresh={refresh} />}
        {page === "kyc" && isAdmin && <KycReview users={data.users} documents={data.kycDocuments} session={session} refresh={refresh} profile={profile} />}
        {page === "rules" && isAdmin && <Rules rules={rules} session={session} refresh={refresh} />}
      </main>
    </div>
  );
}
