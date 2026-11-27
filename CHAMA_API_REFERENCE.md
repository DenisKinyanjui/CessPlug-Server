# Chama API Reference

## Base URLs
- Admin API: `http://localhost:5000/api/admin/chamas`
- User API: `http://localhost:5000/api/chamas`

## Authentication
All endpoints require:
```
Authorization: Bearer <JWT_TOKEN>
Content-Type: application/json
```

---

## ADMIN ENDPOINTS

### Create Chama Group
```
POST /api/admin/chamas

Body:
{
  "name": "Savings Group A",
  "description": "Monthly savings circle",
  "weeklyContribution": 500,
  "maxMembers": 10,
  "notes": "Optional notes"
}

Response (201):
{
  "success": true,
  "message": "Chama group created successfully",
  "data": {
    "_id": "...",
    "name": "Savings Group A",
    "status": "draft",
    "members": [],
    "currentWeek": 1,
    "currentTurnPosition": 1,
    "createdBy": "...",
    "createdAt": "2024-01-23T..."
  }
}
```

### List All Chama Groups
```
GET /api/admin/chamas?status=active&search=GroupA

Query Params:
- status: draft|active|completed|paused (optional)
- search: Search by group name (optional)

Response (200):
{
  "success": true,
  "data": [
    {
      "_id": "...",
      "name": "Savings Group A",
      "status": "active",
      "memberCount": 5,
      "maxMembers": 10,
      "weeklyContribution": 500,
      "currentWeek": 3,
      "currentTurnPosition": 2,
      "members": [
        {
          "_id": "...",
          "userId": {
            "_id": "...",
            "name": "John Doe",
            "email": "john@example.com"
          },
          "position": 1,
          "joinedAt": "..."
        }
      ]
    }
  ]
}
```

### Get Group Details
```
GET /api/admin/chamas/:groupId

Response (200):
{
  "success": true,
  "data": {
    "_id": "...",
    "name": "Savings Group A",
    "status": "active",
    "members": [...],
    "stats": {
      "groupId": "...",
      "groupName": "Savings Group A",
      "memberCount": 5,
      "currentWeek": 3,
      "currentTurnPosition": 2,
      "currentWeekStats": {
        "totalContributed": 2500,
        "expectedTotal": 2500,
        "remainingAmount": 0,
        "contributionPercentage": 100
      },
      "totalRedemptions": 1500,
      "members": [
        {
          "userId": "...",
          "userName": "John Doe",
          "position": 1,
          "contributionStatus": "paid",
          "amount": 500
        }
      ]
    }
  }
}
```

### Add Member to Group
```
POST /api/admin/chamas/:groupId/add-member

Body:
{
  "userId": "user_object_id",
  "position": 1
}

Response (200):
{
  "success": true,
  "message": "Member added successfully",
  "data": {
    "_id": "...",
    "name": "Savings Group A",
    "members": [
      {
        "userId": "...",
        "position": 1,
        "joinedAt": "..."
      }
    ]
  }
}

Errors:
- 400: Position taken, user already member, group full
- 404: User or group not found
- 403: Cannot add to active group
```

### Remove Member from Group
```
DELETE /api/admin/chamas/:groupId/members/:userId

Response (200):
{
  "success": true,
  "message": "Member removed successfully",
  "data": {...}
}

Errors:
- 403: Cannot remove from active group
```

### Activate Group
```
POST /api/admin/chamas/:groupId/activate

Body: {} (empty)

Response (200):
{
  "success": true,
  "message": "Chama group activated successfully",
  "data": {
    "_id": "...",
    "name": "Savings Group A",
    "status": "active",
    "activatedAt": "2024-01-23T...",
    "currentTurnPosition": 1,
    "currentWeek": 1,
    "contributionWindow": {
      "startDate": "2024-01-23T...",
      "endDate": "2024-01-30T..."
    }
  }
}

Errors:
- 400: Less than 2 members, already active
- 404: Group not found
```

### Record Contribution as Paid
```
POST /api/admin/chamas/:groupId/mark-contribution

Body:
{
  "userId": "user_object_id",
  "weekNumber": 1,
  "amount": 500,
  "paymentMethod": "mpesa|cash|bank_transfer",
  "transactionId": "optional_ref_number"
}

Response (200):
{
  "success": true,
  "message": "Contribution marked as paid",
  "data": {
    "_id": "...",
    "userId": "...",
    "chamaGroupId": "...",
    "weekNumber": 1,
    "amount": 500,
    "paid": true,
    "paidAt": "2024-01-23T...",
    "paymentMethod": "mpesa",
    "transactionId": "...",
    "recordedBy": "admin_id"
  }
}

Notes:
- Auto-resolves defaulter status if applicable
- Creates new or updates existing contribution for week
```

### Rotate to Next Turn
```
POST /api/admin/chamas/:groupId/next-turn

Body: {} (empty)

Response (200):
{
  "success": true,
  "message": "Rotated to next turn",
  "data": {
    "_id": "...",
    "name": "Savings Group A",
    "currentTurnPosition": 2,
    "currentWeek": 2,
    "contributionWindow": {
      "startDate": "2024-01-23T...",
      "endDate": "2024-01-30T..."
    }
  }
}

Behavior:
- Advances to the next assigned member and increments the week
- After the final assigned member's week, marks the group completed
- Total weeks is derived from the number of assigned members
- Updates contribution window (7 days from now)
- Must be manually triggered by admin
```

---

## USER ENDPOINTS

### Get My Chama Groups
```
GET /api/chamas/my

Response (200):
{
  "success": true,
  "data": [
    {
      "_id": "...",
      "name": "Savings Group A",
      "status": "active",
      "members": [...],
      "userPosition": 2,
      "joinedAt": "2024-01-20T...",
      "eligibility": {
        "isEligible": true,
        "reason": "User is eligible to redeem"
      },
      "currentWeekContribution": {
        "amount": 500,
        "paid": true,
        "paidAt": "2024-01-22T..."
      }
    }
  ]
}
```

### Get Group Details
```
GET /api/chamas/:groupId

Response (200):
{
  "success": true,
  "data": {
    "_id": "...",
    "name": "Savings Group A",
    "status": "active",
    "members": [...],
    "userEligibility": {
      "eligible": true,
      "reason": "User is eligible to redeem",
      "group": {...},
      "userPosition": 2,
      "maxRedemptionAmount": 500
    }
  }
}

Errors:
- 403: User not a member
- 404: Group not found
```

### Check Redemption Eligibility
```
GET /api/chamas/:groupId/eligibility

Response (200):
{
  "success": true,
  "data": {
    "eligible": true,
    "reason": "User is eligible to redeem",
    "group": {...},
    "userPosition": 2,
    "maxRedemptionAmount": 500
  }
}

Ineligible Response (403):
{
  "success": false,
  "message": "Not your turn. Current turn: Position 1, Your position: 2",
  "eligibilityDetails": {
    "eligible": false,
    "reason": "Not your turn...",
    "group": {...},
    "userPosition": 2
  }
}

Reasons for Ineligibility:
- "Chama group not found"
- "Chama group is not active (status: draft)"
- "User is not a member of this chama group"
- "Not your turn. Current turn: Position X, Your position: Y"
- "You are marked as a defaulter in this chama group"
```

### Get Redemption History
```
GET /api/chamas/:groupId/redemptions

Response (200):
{
  "success": true,
  "data": [
    {
      "_id": "...",
      "userId": "...",
      "chamaGroupId": "...",
      "orderId": {...},
      "weekNumber": 1,
      "amountRedeemed": 500,
      "amountOutsideChama": 200,
      "status": "completed",
      "createdAt": "2024-01-20T...",
      "updatedAt": "2024-01-20T..."
    }
  ]
}
```

---

## ORDER CREATION WITH CHAMA

### Create Order with Chama Redemption
```
POST /api/orders

Body:
{
  "orderItems": [
    {
      "productId": "...",
      "quantity": 2,
      "price": 300
    }
  ],
  "deliveryMethod": "home_delivery",
  "shippingAddress": {
    "address": "123 Main St",
    "city": "Nairobi",
    "postalCode": "00100",
    "country": "Kenya"
  },
  "paymentMethod": "mpesa",
  "itemsPrice": 600,
  "taxPrice": 60,
  "shippingPrice": 50,
  "totalPrice": 710,
  
  // NEW: Chama fields
  "useChamaCredit": true,
  "chamaGroupId": "chama_group_id"
}

Response (201):
{
  "success": true,
  "message": "Order created successfully",
  "data": {
    "order": {
      "_id": "...",
      "user": "...",
      "orderItems": [...],
      "totalPrice": 710,
      "paymentMethod": "mpesa",
      "status": "pending",
      "createdAt": "2024-01-23T..."
    }
  }
}

Errors:
- 403: User not eligible for chama redemption
- 400: Validation errors

Notes:
- If totalPrice > maxRedemptionAmount: 
  - amountRedeemed = maxRedemptionAmount
  - amountOutsideChama = totalPrice - maxRedeemed
- Chama redemption is logged automatically
- Order is created normally regardless of chama source
```

---

## Error Response Format

```json
{
  "success": false,
  "message": "Descriptive error message",
  "eligibilityDetails": {
    "eligible": false,
    "reason": "...",
    "group": {...},
    "userPosition": 2
  }
}
```

### HTTP Status Codes
- 200: Success (GET, POST updates)
- 201: Created (POST new resources)
- 400: Bad Request (validation failure)
- 403: Forbidden (authorization failure, ineligibility)
- 404: Not Found (resource doesn't exist)
- 500: Server Error

---

## Key Business Rules to Remember

1. **Eligibility Checks Multiple Factors:**
   - Group must be active
   - User must be a member
   - User's position must match currentTurnPosition
   - User must not be marked as defaulter

2. **Activation is Permanent:**
   - Cannot add/remove members after activation
   - Cannot change turn order after activation

3. **Turn Rotation:**
   - Manual admin action (not automatic)
  - Advances through assigned member positions, one per week
  - Completes after each assigned member has had one week

4. **Contributions:**
   - Weekly, not automatic
   - Admin records contributions
   - Can mark paid with various payment methods
   - Auto-resolves defaulter when recorded

5. **Redemptions:**
   - Capped at weeklyContribution amount
   - Excess paid via paymentMethod (M-Pesa, etc.)
   - Logged in ChamaRedemption
   - Cannot refund to cash

6. **Defaulters:**
   - Cannot redeem when marked
   - Auto-resolved when contribution recorded
   - Or manually resolved by admin
