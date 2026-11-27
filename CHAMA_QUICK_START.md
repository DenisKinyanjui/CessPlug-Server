# Chama Module - Quick Start

## 🎯 One-Minute Overview

The CessPlug backend now supports **Chama** - a group-based rotating purchase system where members take turns redeeming goods using group credit instead of cash.

### What's a Chama?
- Group of users (2-10 members)
- Each week, one member gets their turn
- Member can redeem goods up to their weekly contribution amount
- If order > contribution: pay difference via M-Pesa
- If member misses contribution: marked as defaulter, cannot redeem

---

## ⚡ Quick API Examples

### 1. Create Chama Group (Admin)
```bash
curl -X POST http://localhost:5000/api/admin/chamas \
  -H "Authorization: Bearer ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Office Savings Circle",
    "weeklyContribution": 500,
    "maxMembers": 5
  }'
```

### 2. Add Members (Admin)
```bash
curl -X POST http://localhost:5000/api/admin/chamas/GROUP_ID/add-member \
  -H "Authorization: Bearer ADMIN_TOKEN" \
  -d '{ "userId": "USER_ID", "position": 1 }'

# Repeat for positions 2, 3, 4, 5
```

### 3. Activate Group (Admin)
```bash
curl -X POST http://localhost:5000/api/admin/chamas/GROUP_ID/activate \
  -H "Authorization: Bearer ADMIN_TOKEN" \
  -d '{}'

# Now group is active, members are locked, turn rotation can begin
```

### 4. Record Contributions (Admin - Weekly)
```bash
curl -X POST http://localhost:5000/api/admin/chamas/GROUP_ID/mark-contribution \
  -H "Authorization: Bearer ADMIN_TOKEN" \
  -d '{
    "userId": "USER_ID_1",
    "weekNumber": 1,
    "amount": 500,
    "paymentMethod": "mpesa",
    "transactionId": "MEB123XYZ"
  }'

# Do same for all members
```

### 5. Check if Eligible (User)
```bash
curl -X GET http://localhost:5000/api/chamas/GROUP_ID/eligibility \
  -H "Authorization: Bearer USER_TOKEN"

# Response: { "eligible": true, "maxRedemptionAmount": 500 }
# Or: { "eligible": false, "reason": "Not your turn..." }
```

### 6. Redeem Goods (User)
```bash
curl -X POST http://localhost:5000/api/orders \
  -H "Authorization: Bearer USER_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "orderItems": [...],
    "totalPrice": 300,
    "paymentMethod": "mpesa",
    "deliveryMethod": "home_delivery",
    "shippingAddress": {...},
    "useChamaCredit": true,
    "chamaGroupId": "GROUP_ID"
  }'

# Order created! 300 deducted from chama credit (max 500)
```

### 7. Rotate to Next Turn (Admin - Weekly)
```bash
curl -X POST http://localhost:5000/api/admin/chamas/GROUP_ID/next-turn \
  -H "Authorization: Bearer ADMIN_TOKEN" \
  -d '{}'

# Now next member can redeem
```

---

## 📁 File Locations

```
CessPlug-Server/
├── models/
│   ├── ChamaGroup.js           ← New: Group management
│   ├── ChamaContribution.js     ← New: Weekly payments
│   ├── ChamaRedemption.js       ← New: Order logging
│   └── User.js                  ← Modified: Added chama fields
├── services/
│   └── chamaService.js          ← New: Business logic
├── controllers/
│   ├── chamaController.js       ← New: API handlers
│   └── orderController.js       ← Modified: Order chama support
├── middleware/
│   └── chama.js                 ← New: Eligibility checking
├── routes/
│   └── chamaRoutes.js           ← New: Route definitions
├── server.js                    ← Modified: Route registration
└── Docs/
    ├── CHAMA_MODULE_IMPLEMENTATION.md    ← Technical spec
    ├── CHAMA_API_REFERENCE.md            ← Full API docs
    ├── CHAMA_TESTING_GUIDE.md            ← How to test
    ├── CHAMA_IMPLEMENTATION_SUMMARY.md   ← Project summary
    └── CHAMA_QUICK_START.md              ← This file!
```

---

## 🔑 Key Concepts

### Group Status
```
draft     → Add members here, cannot redeem
activated → Locked members, can redeem, can rotate
completed → Group finished
paused    → Temporarily halted
```

### Turn Rotation
- **Week**: One per assigned member
- **Position**: Assigned member's position
- **Current Turn**: Only user at position=currentTurnPosition can redeem
- **After the Week**: Admin calls `next-turn` to advance to the next assigned member
- **Cycle Completion**: The group completes after the final assigned member's week

### Eligibility (All Must Be True)
- ✓ Group exists and is **active**
- ✓ User is a **member** of the group
- ✓ User's position = **currentTurnPosition**
- ✓ User is **NOT** marked as defaulter

If any fails → redemption blocked with 403 error

### Contribution Tracking
- Admin records weekly contributions
- Marks paid with payment method (M-Pesa, cash, bank)
- If missed: user marked as defaulter
- Cannot redeem until contribution recorded

---

## 📊 Example Workflow Timeline

```
Week 1:
  Mon: Admin records all 5 members paid 500 each
  Tue: Member 1 (position 1) can redeem up to 500 KES
  Wed: Member 1 orders 700 KES worth
       → 500 from chama credit
       → 200 more via M-Pesa
  Thu: Admin rotates to next turn (currentTurnPosition: 2)

Week 2:
  Mon: Admin records contributions again
       Member 3 missed payment → marked as defaulter
  Tue: Member 2 (position 2) can redeem
       Member 3 (position 3) CANNOT redeem (defaulter)
  Wed: Admin records Member 3's late payment
       Member 3 automatically unmarked as defaulter
  Thu: Admin rotates to next turn (currentTurnPosition: 3)

Week 3:
  Tue: Member 3 (position 3) can now redeem (paid up)
  ...
```

---

## 🛠️ Admin Checklist (Weekly)

Every week, admin does:

1. **Record Contributions**
   ```
   POST /api/admin/chamas/{groupId}/mark-contribution
   ```
   For each member, mark paid or note absence

2. **Mark Defaulters** (if any missed)
   - Automatic when not marked paid
   - Or manually via database

3. **Manage Redeemers**
   - Monitor who redeems and amounts
   - View via `GET /api/admin/chamas/{groupId}`

4. **Rotate Turn** (usually at week end)
   ```
   POST /api/admin/chamas/{groupId}/next-turn
   ```
   Moves to next member

5. **Resolve Defaulters** (when payment comes in)
   - Record late contribution
   - Auto-resolves defaulter status

---

## 👤 User Checklist (Weekly)

When it's your turn:

1. **Check Eligibility**
   ```
   GET /api/chamas/{groupId}/eligibility
   ```
   Should show `eligible: true`

2. **View Your Groups**
   ```
   GET /api/chamas/my
   ```
   See all your groups, your positions, status

3. **Make Purchases**
   ```
   POST /api/orders
   with useChamaCredit: true
   ```
   Up to your weekly contribution amount

4. **Check History**
   ```
   GET /api/chamas/{groupId}/redemptions
   ```
   See all your past redemptions

---

## 🔒 Security Points

- Only **admins** can create/manage groups
- Only **members** can see group details
- Only **eligible** users can redeem
- **Defaulters** blocked automatically
- All actions **logged** for audit
- **JWT token** required for all endpoints

---

## ⚠️ Important Rules

1. **Activation is Permanent**
   - Can't add/remove members after activation
   - Can't change turn order

2. **Turn Rotation is Manual**
   - Admin must call `/next-turn` endpoint
   - Not automatic (allows flexibility)

3. **Chama Credit is Non-Refundable**
   - Cannot refund used credit to cash
   - Can only use for orders

4. **Member-Based Cycle**
   - Advances through assigned member positions, one per week
   - Completes after the final assigned member's week

5. **Weekly Contributions Required**
   - Admin must record each week
   - Missed contribution = defaulter
   - Late payment resolves it

---

## 🐛 Troubleshooting

### "Not your turn"
- **Problem**: You tried to redeem but it's not your position
- **Solution**: Wait for admin to rotate turn OR check `/eligibility` to see current position

### "User is not a member"
- **Problem**: You tried to access a group you're not in
- **Solution**: Admin needs to add you via `/add-member`

### "Chama group is not active"
- **Problem**: Group is still in draft status
- **Solution**: Admin needs to call `/activate` first

### "You are marked as a defaulter"
- **Problem**: You missed a contribution
- **Solution**: Make the payment, admin records it via `/mark-contribution`, auto-resolves

### "Chama group not found"
- **Problem**: Group ID doesn't exist
- **Solution**: Check group ID is correct, verify group exists

---

## 📞 Need Help?

- **API Questions?** → See `CHAMA_API_REFERENCE.md`
- **Technical Details?** → See `CHAMA_MODULE_IMPLEMENTATION.md`
- **How to Test?** → See `CHAMA_TESTING_GUIDE.md`
- **Project Overview?** → See `CHAMA_IMPLEMENTATION_SUMMARY.md`

---

## 🚀 Quick Implementation Test

To verify it's working:

```bash
# 1. Start server
npm run dev

# 2. Create test group
POST /api/admin/chamas with admin token
→ Should return 201 with groupId

# 3. Add test user
POST /api/admin/chamas/{groupId}/add-member
→ Should return 200

# 4. Activate
POST /api/admin/chamas/{groupId}/activate
→ Should return 200 with status: "active"

# 5. Check eligibility
GET /api/chamas/{groupId}/eligibility with user token
→ Should return eligible: true or false (depends on position)

# If all 5 steps work → Chama module is live! ✅
```

---

## ✨ That's It!

You now understand:
- ✓ What a chama is
- ✓ How groups work
- ✓ Admin responsibilities
- ✓ User workflow
- ✓ Key API calls
- ✓ Common issues

**Ready to integrate with your frontend? Check CHAMA_API_REFERENCE.md for all endpoints!**

---

Generated: January 23, 2026
Status: Production Ready ✅
