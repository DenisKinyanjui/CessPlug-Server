# CessPlug Chama Module - Implementation Complete

## Overview
The CessPlug backend has been successfully extended with a complete chama (group-based rotating purchase) system. All existing functionality is preserved while new chama features are isolated in their own module.

## Architecture

### 1. New MongoDB Models

#### ChamaGroup.js
- **Purpose**: Stores chama group information
- **Fields**:
  - `name`: Group name (unique)
  - `description`: Group description
  - `weeklyContribution`: Amount each member contributes (default: 500)
  - `maxMembers`: Max group size (default: 10, min: 2, max: 10)
  - `members[]`: Array of {userId, position, joinedAt}
  - `currentWeek`: Current week in the member-based cycle (1 to totalWeeks)
  - `currentTurnPosition`: Current turn's position number
  - `startDate`: When group started
  - `status`: draft | active | completed | paused
  - `activatedAt`: When group was activated
  - `createdBy`: Admin who created it
  - `contributionWindow`: {startDate, endDate} for current week
- **Indexes**: status, members.userId, createdBy, name

#### ChamaContribution.js
- **Purpose**: Tracks individual contributions
- **Fields**:
  - `userId`: Who contributed
  - `chamaGroupId`: Which group
  - `weekNumber`: Which week (1-10)
  - `amount`: Contribution amount
  - `paid`: Boolean flag
  - `paidAt`: Payment timestamp
  - `paymentMethod`: mpesa | cash | bank_transfer
  - `transactionId`: Payment reference
  - `recordedBy`: Admin who recorded it
- **Constraint**: Unique per (userId, chamaGroupId, weekNumber)

#### ChamaRedemption.js
- **Purpose**: Logs all redemptions (order use of chama credit)
- **Fields**:
  - `userId`: Who redeemed
  - `chamaGroupId`: Which group
  - `orderId`: Associated order
  - `weekNumber`: Which week redeemed
  - `amountRedeemed`: Amount from chama credit
  - `amountOutsideChama`: Amount paid separately (if order > credit)
  - `status`: pending | completed | failed | cancelled
  - `cancelReason`: If cancelled

### 2. User Model Extensions

```javascript
// New fields added:
chamaGroups: [{
  chamaGroupId: ObjectId,
  position: Number,
  joinedAt: Date
}]
isChamaDefaulter: Boolean
chamaDefaulterGroups: [{
  chamaGroupId: ObjectId,
  reason: enum,
  markedAt: Date,
  resolvedAt: Date
}]
```

## Services

### chamaService.js
Core business logic file with 8 main functions:

#### 1. `checkChamaEligibility(userId, chamaGroupId)`
Validates if user can redeem:
- ✓ Group exists and is active
- ✓ User is a member
- ✓ User's position matches currentTurnPosition
- ✓ User is not marked as defaulter
- Returns: `{ eligible, reason, group, userPosition, maxRedemptionAmount }`

#### 2. `getUserChamaGroups(userId)`
Fetches all groups a user belongs to with:
- Group details
- Eligibility status
- Current week contribution status
- Returns: Array of enriched group objects

#### 3. `markAsDefaulter(userId, chamaGroupId, reason)`
Marks user as unable to redeem:
- Adds entry to `chamaDefaulterGroups`
- Sets `isChamaDefaulter` flag to true
- Can specify reason: missed_contribution | failed_redemption_refund | other

#### 4. `resolveDefaulter(userId, chamaGroupId)`
Clears defaulter status:
- Sets `resolvedAt` timestamp
- Updates general defaulter flag

#### 5. `getChamaGroupStats(chamaGroupId)`
Returns comprehensive group statistics:
- Current week contributions (paid vs pending)
- Total contributed vs expected
- Total redemptions
- Per-member contribution status
- Contribution percentage

#### 6. `rotateTurn(chamaGroupId)`
Moves to next member's turn:
- Increments `currentTurnPosition`
- Resets to position 1 when round completes
- Increments week (1-10 cycle)
- Updates contribution window
- **Admin-triggered, not automatic**

#### 7. `createChamaRedemption(data)`
Records a redemption event:
- Creates ChamaRedemption document
- Sets status to 'completed'
- Tracks both chama credit and outside payments

#### 8. `getMemberRedemptionHistory(userId, chamaGroupId)`
Retrieves user's redemption history:
- Sorted by date
- Includes order details

## Controller

### chamaController.js

#### Admin Endpoints (All require JWT + admin role)

**POST /api/admin/chamas**
- Create new chama group
- Validation: name unique, 2-10 max members, min 100 contribution
- Returns: New group object

**GET /api/admin/chamas**
- List all groups
- Filters: status, search by name
- Returns: Array of groups with members and creator

**GET /api/admin/chamas/:id**
- Get single group with stats
- Returns: Group + statistics

**POST /api/admin/chamas/:id/add-member**
- Add user to group (before activation only)
- Validates: position available, user not already member, group not full
- Adds group to user's chamaGroups
- Returns: Updated group

**DELETE /api/admin/chamas/:id/members/:userId**
- Remove member (before activation only)
- Returns: Updated group

**POST /api/admin/chamas/:id/activate**
- Lock members and activate
- Requires: At least 2 members
- Sets: status=active, currentTurnPosition=1, currentWeek=1
- Returns: Activated group

**POST /api/admin/chamas/:id/mark-contribution**
- Record member contribution
- Creates or updates ChamaContribution
- Auto-resolves defaulter if this was missed contribution
- Fields: userId, weekNumber, amount, paymentMethod, transactionId
- Returns: Contribution record

**POST /api/admin/chamas/:id/next-turn**
- Rotate to next member's turn
- Manual admin trigger (not automatic)
- Returns: Updated group with new currentTurnPosition

#### User Endpoints (All require JWT authentication)

**GET /api/chamas/my**
- Get all groups user belongs to
- Includes eligibility status
- Includes current week contribution status
- Returns: Array of enriched groups

**GET /api/chamas/:id**
- Get group details
- Validates user is member
- Includes user's eligibility
- Returns: Group + eligibility info

**GET /api/chamas/:id/eligibility**
- Check if eligible to redeem
- Returns: `{ eligible, reason, maxRedemptionAmount }`

**GET /api/chamas/:id/redemptions**
- Get user's redemption history
- Returns: Array of past redemptions

## Middleware

### chama.js

#### `verifyChamaEligibility(req, res, next)`
- Validates user can redeem from specified group
- Attaches `req.chamaContext` with eligibility details
- Returns 403 if not eligible
- Used in order redemption flow

#### `requireAdmin(req, res, next)`
- Checks if user.role === 'admin'
- Used in admin routes

## Routes

### chamaRoutes.js
Registers all endpoints:
- Admin routes: `/api/admin/chamas/*`
- User routes: `/api/chamas/*`

## Order Integration

### orderController.js Extensions

**New request body fields for createOrder:**
```javascript
useChamaCredit: boolean      // Whether to use chama credit
chamaGroupId: ObjectId       // Which group to redeem from
```

**Chama validation flow:**
1. If `useChamaCredit=true` and `chamaGroupId` provided
2. Call `chamaService.checkChamaEligibility()`
3. Return 403 if not eligible
4. Store eligibility context in `chamaContext`
5. After order creation, call `chamaService.createChamaRedemption()`
6. Records amount redeemed + amount paid outside chama

**Key behavior:**
- If order total > max redemption amount: difference must be paid via `paymentMethod` (M-Pesa, etc.)
- Chama redemptions cannot be refunded to cash
- Chama orders are treated like normal orders otherwise

## Business Logic Rules (Critical)

### Group Creation & Activation
1. Only admins can create groups
2. Groups start in 'draft' status
3. Admins add members before activation (locked after)
4. Minimum 2 members required before activation
5. Once activated: members list locked, turn order locked

### Weekly Rotation
1. `currentTurnPosition` indicates the assigned member whose turn it is
2. Only user at that position can redeem
3. Admin must trigger `next-turn` endpoint (not automatic)
4. Each turn advances to the next assigned member and increments the week
5. The group completes after every assigned member has had one week
6. Total weeks is derived from the number of assigned members

### Redemption Rules
1. User must be eligible to redeem
2. Can redeem up to `weeklyContribution` amount
3. Order total > contribution → difference paid separately
4. Creates normal Order with paymentMethod specified
5. Chama redemption logged in ChamaRedemption
6. Cannot refund chama redemptions to cash

### Defaulter Logic
1. If member misses weekly contribution: admin marks as defaulter
2. Defaulter cannot redeem until resolved
3. When contribution is later recorded: auto-resolve defaulter
4. Can also be marked for: failed_redemption_refund, other
5. Resolved by admin action or auto-resolution

### Contribution Tracking
1. Admin records contributions each week
2. Can mark multiple payment methods
3. Unique constraint: (userId, chamaGroupId, weekNumber)
4. Soft tracking: paid=false until explicitly marked paid

## Database Queries & Indexes

### Optimized Indexes
All models have indexes for:
- Quick membership lookups
- Status filtering
- Date range queries
- User lookups

### Example Queries
```javascript
// Find active groups user belongs to
User.findById(userId).populate('chamaGroups.chamaGroupId', { status: 'active' })

// Get group members with contribution status
ChamaGroup.findById(groupId)
  .populate('members.userId')
  .lean()

// Check contribution for week
ChamaContribution.findOne({ userId, chamaGroupId, weekNumber })

// Get redemption history
ChamaRedemption.find({ userId, chamaGroupId }).sort({ createdAt: -1 })
```

## Error Handling

All endpoints return structured JSON:
```javascript
{
  success: boolean,
  message: string,
  data: object,
  eligibilityDetails: object  // For eligibility failures
}
```

Common error codes:
- 400: Validation failed (missing fields, constraints)
- 403: Not authorized (not member, not admin, not eligible, not defaulter)
- 404: Resource not found (group, user, order)
- 500: Server error with descriptive message

## Logging

All chama operations log to console:
- Group activation
- Member additions/removals
- Contribution recordings
- Turn rotations
- Redemption creations
- Defaulter markings/resolutions
- Eligibility checks

## Integration Points with Existing System

1. **Authentication**: Uses existing JWT middleware (`protect`)
2. **Authorization**: Uses existing admin middleware (`admin`)
3. **Order System**: Extends createOrder with chama fields
4. **User System**: Extends User model
5. **Commission System**: Separate from chama (no conflicts)
6. **Payment System**: M-Pesa handles non-chama portions

## Testing Scenarios

### Happy Path
1. Create chama group (admin)
2. Add 3 members at positions 1, 2, 3
3. Activate group
4. Member at position 1 creates order with chamaCredit
5. Redemption recorded
6. Admin rotates to next turn
7. Member at position 2 can now redeem

### Edge Cases
1. User tries to redeem when not their turn → 403
2. User redeems more than weeklyContribution → remainder via M-Pesa
3. User marked defaulter tries to redeem → 403
4. Admin records late contribution → auto-resolve defaulter
5. User redeemed without paying remainder → flagged in order

## Database Considerations

### Compound Unique Constraints
- ChamaContribution: (userId, chamaGroupId, weekNumber)
- Prevents duplicate contribution records

### Virtual Fields
- ChamaGroup.memberCount: Returns members.length
- Available in JSON responses if requested

### Soft Deletes
- No soft delete implemented (explicit removal only)
- Completed groups remain in database for history

## Security Features

1. **Input Validation**: All fields validated
2. **Authorization**: Admin-only actions enforced
3. **Membership Verification**: User membership required
4. **Eligibility Checks**: Multi-factor validation
5. **Audit Trail**: All actions logged
6. **Immutability**: Active groups cannot be modified

## Future Enhancements

1. Automatic weekly rotation (cron jobs)
2. SMS/email notifications for turn rotation
3. Contribution reminders
4. Group analytics dashboard
5. Bulk contribution uploads
6. Partial refunds for excess payments
7. Group dissolution procedures
8. Member replacement/substitution
9. Emergency defaulter override
10. Weekly settlement reports

## File Summary

### Created Files
- `models/ChamaGroup.js` (95 lines)
- `models/ChamaContribution.js` (58 lines)
- `models/ChamaRedemption.js` (54 lines)
- `services/chamaService.js` (308 lines)
- `controllers/chamaController.js` (437 lines)
- `middleware/chama.js` (48 lines)
- `routes/chamaRoutes.js` (36 lines)

### Modified Files
- `models/User.js` - Added 31 lines for chama fields
- `controllers/orderController.js` - Added 64 lines for chama support
- `server.js` - Added 2 lines for route registration

### Total New Code: ~1,131 lines
### No Breaking Changes: All existing functionality preserved
