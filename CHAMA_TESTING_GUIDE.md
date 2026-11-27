# Chama Module - Setup & Testing Guide

## Installation & Setup

### Prerequisites
- Node.js with npm installed
- CessPlug Server running
- MongoDB connected
- Admin JWT token for testing

### Step 1: No Additional Dependencies Required
All chama code uses existing dependencies:
- mongoose (already installed)
- express (already installed)
- JWT auth (already configured)

### Step 2: Database Indexes
Indexes are auto-created by Mongoose on first document insert. Manual creation (optional):

```javascript
// In MongoDB client:
db.chamagroups.createIndex({ status: 1 })
db.chamagroups.createIndex({ "members.userId": 1 })
db.chamagroups.createIndex({ createdBy: 1 })
db.chamacontributions.createIndex({ userId: 1, chamaGroupId: 1, weekNumber: 1 }, { unique: true })
db.chamaredemptions.createIndex({ userId: 1, chamaGroupId: 1 })
```

### Step 3: Verify Installation
Check that these files exist:
- ✓ `/models/ChamaGroup.js`
- ✓ `/models/ChamaContribution.js`
- ✓ `/models/ChamaRedemption.js`
- ✓ `/services/chamaService.js`
- ✓ `/controllers/chamaController.js`
- ✓ `/middleware/chama.js`
- ✓ `/routes/chamaRoutes.js`
- ✓ Updated: `/models/User.js`
- ✓ Updated: `/controllers/orderController.js`
- ✓ Updated: `/server.js`

### Step 4: Test Server Start
```bash
cd CessPlug-Server
npm run dev
```

Should see:
```
✅ MongoDB Connected: localhost
🚀 Server running on port 5000
```

---

## Testing Workflow

### Test Data Setup

#### 1. Create Admin User (if not exists)
Use existing admin user or create via auth endpoints

#### 2. Create Test Users (need at least 3)
```bash
# Use existing auth endpoints or create manually in MongoDB
# Need users with IDs for chama group members
```

#### 3. Get JWT Token
```bash
POST http://localhost:5000/api/auth/login
{
  "email": "admin@example.com",
  "password": "password123"
}

Response includes: "token": "eyJhbGc..."
```

---

## API Testing Scenarios

### Scenario 1: Create and Activate Chama Group

**Step 1: Create Group**
```bash
POST http://localhost:5000/api/admin/chamas
Authorization: Bearer <ADMIN_TOKEN>
Content-Type: application/json

{
  "name": "Test Savings Circle 1",
  "description": "Testing chama functionality",
  "weeklyContribution": 500,
  "maxMembers": 3
}
```

Expected: `201` with group data including `status: "draft"`

**Step 2: Get User IDs**
- Get 3 user IDs from database or existing users
- Note their ObjectIds

**Step 3: Add Members**
```bash
POST http://localhost:5000/api/admin/chamas/{groupId}/add-member
Authorization: Bearer <ADMIN_TOKEN>

{
  "userId": "user_id_1",
  "position": 1
}
```

Repeat for positions 2 and 3 with user_id_2 and user_id_3

Expected: `200` with updated group showing 3 members

**Step 4: Activate Group**
```bash
POST http://localhost:5000/api/admin/chamas/{groupId}/activate
Authorization: Bearer <ADMIN_TOKEN>
Content-Type: application/json

{}
```

Expected: `200` with `status: "active"`, `activatedAt` timestamp

### Scenario 2: Check User Eligibility

**Step 1: Get User's Groups**
```bash
GET http://localhost:5000/api/chamas/my
Authorization: Bearer <USER_TOKEN_1>
```

Expected: `200` with array including the test group

**Step 2: Check Eligibility**
```bash
GET http://localhost:5000/api/chamas/{groupId}/eligibility
Authorization: Bearer <USER_TOKEN_1>
```

Expected (first user):
```json
{
  "success": true,
  "data": {
    "eligible": true,
    "reason": "User is eligible to redeem",
    "userPosition": 1,
    "maxRedemptionAmount": 500
  }
}
```

Expected (other users at position 1):
```json
{
  "success": false,
  "message": "Not your turn. Current turn: Position 1, Your position: 2",
  "eligibilityDetails": {
    "eligible": false,
    "userPosition": 2
  }
}
```

### Scenario 3: Record Contribution

**Step 1: Mark User 1's Contribution as Paid**
```bash
POST http://localhost:5000/api/admin/chamas/{groupId}/mark-contribution
Authorization: Bearer <ADMIN_TOKEN>

{
  "userId": "user_id_1",
  "weekNumber": 1,
  "amount": 500,
  "paymentMethod": "mpesa",
  "transactionId": "TEST123456"
}
```

Expected: `200` with contribution record showing `paid: true`, `paidAt` timestamp

**Step 2: Do Same for Other Users**
Mark user_2 and user_3 contributions as paid

### Scenario 4: Create Order with Chama Redemption

**Step 1: Check Eligible User Status**
```bash
GET http://localhost:5000/api/chamas/{groupId}/eligibility
Authorization: Bearer <USER_TOKEN_1>
```

Should show `eligible: true`

**Step 2: Create Order Using Chama Credit**
```bash
POST http://localhost:5000/api/orders
Authorization: Bearer <USER_TOKEN_1>
Content-Type: application/json

{
  "orderItems": [
    {
      "productId": "existing_product_id",
      "productName": "Test Product",
      "quantity": 1,
      "price": 400,
      "image": "..."
    }
  ],
  "deliveryMethod": "home_delivery",
  "shippingAddress": {
    "address": "123 Test St",
    "city": "Nairobi",
    "postalCode": "00100",
    "country": "Kenya"
  },
  "paymentMethod": "mpesa",
  "itemsPrice": 400,
  "taxPrice": 40,
  "shippingPrice": 50,
  "totalPrice": 490,
  "useChamaCredit": true,
  "chamaGroupId": "{groupId}"
}
```

Expected: `201` with order created

**Step 3: Verify Redemption Recorded**
```bash
GET http://localhost:5000/api/chamas/{groupId}/redemptions
Authorization: Bearer <USER_TOKEN_1>
```

Expected: `200` with array including the redemption with:
- `amountRedeemed: 490` (or up to maxRedemptionAmount)
- `status: "completed"`

### Scenario 5: Test Ineligibility Cases

**Case 1: Wrong User's Turn**
```bash
# Try to redeem with user_2 (position 2, but turn 1)
POST http://localhost:5000/api/orders
Authorization: Bearer <USER_TOKEN_2>
{
  "orderItems": [...],
  "useChamaCredit": true,
  "chamaGroupId": "{groupId}"
}
```

Expected: `403` with message "Not your turn..."

**Case 2: Group Not Active**
```bash
# Create new draft group, try to redeem
POST http://localhost:5000/api/orders
{
  "useChamaCredit": true,
  "chamaGroupId": "{draft_groupId}"
}
```

Expected: `403` with message "Chama group is not active (status: draft)"

**Case 3: User Not Member**
```bash
# Try to redeem with unrelated user
POST http://localhost:5000/api/orders
Authorization: Bearer <OTHER_USER_TOKEN>
{
  "useChamaCredit": true,
  "chamaGroupId": "{groupId}"
}
```

Expected: `403` with message "User is not a member..."

### Scenario 6: Rotate Turn

**Step 1: Current State**
```bash
GET http://localhost:5000/api/admin/chamas/{groupId}
Authorization: Bearer <ADMIN_TOKEN>
```

Should show `currentTurnPosition: 1`

**Step 2: Rotate to Next Turn**
```bash
POST http://localhost:5000/api/admin/chamas/{groupId}/next-turn
Authorization: Bearer <ADMIN_TOKEN>

{}
```

Expected: `200` with `currentTurnPosition: 2`

**Step 3: Verify Eligibility Changed**
```bash
# User 2 now eligible
GET http://localhost:5000/api/chamas/{groupId}/eligibility
Authorization: Bearer <USER_TOKEN_2>
```

Expected: `eligible: true`

### Scenario 7: Defaulter Management

**Step 1: Mark User as Defaulter**
```bash
# Admin marks user 2 as missing contribution
PUT http://localhost:5000/api/admin/chamas/{groupId}/mark-contribution
Authorization: Bearer <ADMIN_TOKEN>

{
  "userId": "user_id_2",
  "weekNumber": 2,
  "amount": 0,
  "paid": false
  // Note: Don't mark as paid
}
```

Then manually mark them as defaulter in database:
```javascript
await User.updateOne(
  { _id: user_id_2 },
  { 
    $push: { chamaDefaulterGroups: { chamaGroupId, reason: 'missed_contribution' } },
    isChamaDefaulter: true
  }
)
```

**Step 2: Check Eligibility**
```bash
GET http://localhost:5000/api/chamas/{groupId}/eligibility
Authorization: Bearer <USER_TOKEN_2>
```

Expected: `eligible: false`, reason mentions defaulter

**Step 3: Resolve Defaulter**
Record their contribution as paid:
```bash
POST http://localhost:5000/api/admin/chamas/{groupId}/mark-contribution
Authorization: Bearer <ADMIN_TOKEN>

{
  "userId": "user_id_2",
  "weekNumber": 2,
  "amount": 500,
  "paymentMethod": "mpesa",
  "transactionId": "LATE123"
}
```

Expected: `200` with contribution marked paid, defaulter auto-resolved

**Step 4: Verify Eligibility Restored**
```bash
GET http://localhost:5000/api/chamas/{groupId}/eligibility
Authorization: Bearer <USER_TOKEN_2>
```

Expected: Back to eligible (if it's their turn)

---

## Testing Tools

### Postman Collection
Import the [CHAMA_API_REFERENCE.md](CHAMA_API_REFERENCE.md) endpoints into Postman:
1. Create new collection "CessPlug Chama"
2. Add environment variable: `BASE_URL=http://localhost:5000`
3. Add environment variable: `ADMIN_TOKEN=<your_admin_jwt>`
4. Add environment variable: `USER_TOKEN_1=<user1_jwt>`
5. Create requests from API reference

### cURL Examples
```bash
# Get all chama groups
curl -X GET http://localhost:5000/api/admin/chamas \
  -H "Authorization: Bearer <TOKEN>" \
  -H "Content-Type: application/json"

# Create group
curl -X POST http://localhost:5000/api/admin/chamas \
  -H "Authorization: Bearer <TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Test Group",
    "weeklyContribution": 500,
    "maxMembers": 5
  }'
```

---

## Debugging Tips

### Enable Detailed Logging
Add to `/server.js` or environment:
```javascript
process.env.DEBUG = 'chama:*'
```

Console output shows:
- Chama group creations
- Member additions/removals
- Contribution recordings
- Turn rotations
- Redemption creations
- Eligibility checks

### Database Inspection
```javascript
// In MongoDB client
db.chamagroups.find().pretty()
db.chamacontributions.find().pretty()
db.chamaredemptions.find().pretty()
db.users.findOne({ _id: ObjectId("...") }, { chamaGroups: 1, isChamaDefaulter: 1 })
```

### Common Issues

**Issue: "Chama group not found"**
- Verify groupId is valid ObjectId
- Check group exists in database
- Verify _id format

**Issue: "Cannot add members to active group"**
- Group was already activated
- Create new group and try again
- Or wait for business logic to support member replacement

**Issue: "User is not a member"**
- User was not added to group before activation
- Or wrong userId passed
- Verify user is in group.members array

**Issue: "Not your turn"**
- This is expected! Only user at currentTurnPosition can redeem
- Use next-turn endpoint to rotate
- Verify currentTurnPosition matches user's position

**Issue: "Cannot exceed maximum members"**
- Group has reached maxMembers limit
- Would need to remove a member or increase maxMembers before activation

---

## Performance Notes

### Query Optimization
- All models have appropriate indexes
- Compound indexes for unique constraints
- Lookups are fast even with many groups/members

### Scalability
- Can handle 1000s of groups
- Can handle 1000s of members per group
- Contributions tracking is efficient
- Redemption lookups are indexed

### Caching Considerations
Future enhancement: Cache group stats with 1-minute TTL

---

## Security Checklist

- [x] All admin endpoints require admin role
- [x] All user endpoints require authentication
- [x] Member list locked after activation
- [x] Eligibility checked before every redemption
- [x] Defaulter status enforced
- [x] Input validation on all fields
- [x] Unique constraints on contributions
- [x] Audit trail via logging

---

## Success Criteria

Complete test counts as success when:
1. ✓ Can create draft chama group
2. ✓ Can add members to draft group
3. ✓ Can activate group (locks members)
4. ✓ Only eligible user can redeem
5. ✓ Ineligible users get 403
6. ✓ Redemptions are recorded
7. ✓ Turn rotation works
8. ✓ Defaulters blocked from redemption
9. ✓ Defaulter resolution works
10. ✓ Order integration works seamlessly

---

## Support & Troubleshooting

For issues:
1. Check logs: `console.log` output in terminal
2. Check database: Query MongoDB directly
3. Verify JWT token is valid and not expired
4. Verify user has correct role (admin vs regular user)
5. Check request body format matches API spec
6. Verify content-type: application/json

Common status codes:
- 200: Success
- 201: Created
- 400: Bad request (check validation)
- 403: Forbidden or ineligible
- 404: Not found
- 500: Server error (check console logs)
