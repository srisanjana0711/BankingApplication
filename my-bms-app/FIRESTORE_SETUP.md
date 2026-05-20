# Firestore Security Rules Deployment Guide

## Overview

This guide covers deploying the security rules for both SriBank's private Firestore database and the shared Hub database.

## Prerequisites

- Firebase CLI installed (`npm install -g firebase-tools`)
- Access to Firebase Console for both projects
- Authenticated with `firebase login`

## Security Rules Structure

### Private Database (Sri Bank)
**Project:** `sri-bank-635f0`
**Rules File:** `firestore.rules` (lines 1-123)

**Key Rules:**
- Users can read/write their own profile
- Users can submit KYC documents for themselves
- Users can read transactions involving their accounts
- Admins have full read/write access to all collections
- Accounts can only be created after KYC approval
- Admin-only fields (role, status, kycStatus) are protected

### Hub Database (Shared Network)
**Project:** `sharedhub-75b02`
**Rules File:** `firestore.rules` (lines 125-180)

**Key Rules:**
- All banks can read the banks list (for transfer routing)
- Banks can read their own transfers (incoming + outgoing)
- Only hub admin can write/update transfers
- Email-based authentication for hub admin

---

## Deployment Steps

### Step 1: Initialize Firebase Projects (if not done)

```bash
# From project root
firebase init firestore
```

Select both projects when prompted:
- `sri-bank-635f0` (private database)
- `sharedhub-75b02` (hub database)

### Step 2: Deploy Rules to Private Database

```bash
# Set project to private database
firebase use sri-bank-635f0

# Deploy rules
firebase deploy --only firestore:rules
```

**Expected Output:**
```
✔  Deploy complete!

Project Console: https://console.firebase.google.com/project/sri-bank-635f0
Firestore Rules: https://console.firebase.google.com/project/sri-bank-635f0/firestore/rules
```

### Step 3: Deploy Rules to Hub Database

```bash
# Set project to hub database
firebase use sharedhub-75b02

# Deploy rules
firebase deploy --only firestore:rules
```

**Expected Output:**
```
✔  Deploy complete!

Project Console: https://console.firebase.google.com/project/sharedhub-75b02
Firestore Rules: https://console.firebase.google.com/project/sharedhub-75b02/firestore/rules
```

### Step 4: Verify Rules in Firebase Console

1. Go to [Firebase Console](https://console.firebase.google.com)
2. Select project `sri-bank-635f0`
3. Navigate to **Firestore Database** → **Rules** tab
4. Confirm rules are deployed and showing no errors
5. Repeat for `sharedhub-75b02`

---

## Rules Breakdown

### Private Database - User Access Control

```firestore
match /users/{userId} {
  allow read: if isAuth() && (isUser(userId) || isAdmin());
  allow create: if isAdmin();
  allow update: if isAdmin() || (
    isUser(userId) &&
    !request.resource.data.diff(resource.data).affectedKeys()
      .hasAny(['role', 'status', 'kycStatus'])
  );
}
```

**What this does:**
- ✅ Users can read their own user profile
- ✅ Admins can read all user profiles
- ✅ Only admins can create users
- ✅ Users can update own profile except role, status, kycStatus
- ✅ Only admins can change role, status, kycStatus

### Private Database - Account Access

```firestore
match /accounts/{accountId} {
  allow create: if isAdmin() && (
    get(/databases/$(database)/documents/users/$(request.resource.data.userId))
      .data.kycStatus == 'approved'
  );
}
```

**What this does:**
- ✅ Only admins can create accounts
- ✅ Accounts can only be created if user's kycStatus = 'approved'
- ✅ Prevents account creation before KYC approval (security enforcement)

### Private Database - KYC Documents

```firestore
match /kycDocuments/{documentId} {
  allow create: if isAuth() && isOwnData(request.resource.data.userId);
  allow update: if isAdmin() && (
    !request.resource.data.diff(resource.data)
      .affectedKeys().hasAny(['userId', 'documentType', 'documentNumber', 'fileUrl', 'uploadedAt'])
  );
}
```

**What this does:**
- ✅ Users can submit KYC documents for themselves
- ✅ Only admins can update KYC status/remarks/reviewerId
- ✅ Protects immutable fields (userId, documentType, etc.)

### Hub Database - Transfer Access

```firestore
match /interbank_transfers/{transferId} {
  allow read: if isAuth() && (
    request.auth.email == get(/databases/[bank_db]/documents/banks/$(resource.data.fromBankId)).data.admin_email ||
    request.auth.email == get(/databases/[bank_db]/documents/banks/$(resource.data.toBankId)).data.admin_email
  );
}
```

**What this does:**
- ✅ Each bank can only read their own transfers
- ✅ Hub admin can read all transfers
- ✅ Prevents cross-bank visibility

---

## Troubleshooting

### Rule Deployment Fails

**Error:** `Permission denied on resource /databases/...`

**Solution:** Ensure you're authenticated as a project owner:
```bash
firebase logout
firebase login
firebase use sri-bank-635f0
firebase deploy --only firestore:rules
```

### Rules Not Taking Effect

1. **Clear browser cache** - Firestore caches rules in the client
2. **Restart dev server** - `npm run dev`
3. **Check Firebase Console** - Verify latest rules are deployed

### Testing Rules Locally

Use Firebase Emulator to test rules before deployment:

```bash
# Install emulator
firebase setup:emulators:firestore

# Run emulator
firebase emulators:start
```

Then update `.env` to point to localhost:
```
VITE_PRIVATE_PROJECT_ID=sri-bank-635f0  # Still needed for auth
# Add: FIREBASE_EMULATOR_HOST=localhost:8080
```

---

## Rule Update Workflow

1. **Edit `firestore.rules`** - Make your changes
2. **Test locally** - `firebase emulators:start`
3. **Deploy to staging** - Create staging database copy
4. **Test in staging** - Run integration tests
5. **Deploy to production** - `firebase deploy --only firestore:rules`

---

## Security Checklist

- [ ] Private database rules deployed
- [ ] Hub database rules deployed
- [ ] Rules tested for user isolation
- [ ] KYC approval flow validated
- [ ] Admin-only operations verified
- [ ] Hub admin email configured in rules
- [ ] Bank service account emails configured

---

## Rule Maintenance

### Monthly Review Checklist

- [ ] Review denied request logs in Firebase Console → Firestore → Usage
- [ ] Check for any unexpected permission denials
- [ ] Verify all KYC-gated accounts are properly controlled
- [ ] Audit hub admin access

### When to Update Rules

1. **New collection added** - Add corresponding match/allow rules
2. **New role added** - Update helper functions (isAdmin, isUser, etc.)
3. **New security requirement** - Update validate functions
4. **Performance issue** - Optimize database get() calls

---

## Reference

- [Firestore Security Rules Documentation](https://firebase.google.com/docs/firestore/security/start)
- [Rules Language Reference](https://firebase.google.com/docs/firestore/security/rules-structure)
- [Common Rules Patterns](https://firebase.google.com/docs/firestore/security/rules-patterns)

