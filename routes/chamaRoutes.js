const express = require('express');
const router = express.Router();
const { protect, admin } = require('../middleware/auth');
const { 
  verifyChamaEligibility, 
  requireAdmin 
} = require('../middleware/chama');
const {
  // Admin routes
  createChamaGroup,
  getAllChamaGroups,
  getChamaGroup,
  getChamaStats,
  updateChamaGroup,
  replaceChamaMembers,
  addMemberToChamaGroup,
  addMembersToChamaGroup,
  removeMemberFromChamaGroup,
  activateChamaGroup,
  pauseChamaGroup,
  markContributionPaid,
  rotateToNextTurn,
  // User routes
  getUserChamaGroups,
  getChamaGroupDetails,
  checkEligibility,
  getRedemptionHistory
} = require('../controllers/chamaController');
const { initiateChamaContribution } = require('../controllers/mpesaController');

// ============ ADMIN ROUTES ============
router.post('/admin/chamas', protect, admin, createChamaGroup);
router.get('/admin/chamas', protect, admin, getAllChamaGroups);
router.get('/admin/chamas/stats', protect, admin, getChamaStats);
router.get('/admin/chamas/:id', protect, admin, getChamaGroup);
router.put('/admin/chamas/:id', protect, admin, updateChamaGroup);
router.put('/admin/chamas/:id/members', protect, admin, replaceChamaMembers);
router.post('/admin/chamas/:id/add-members', protect, admin, addMembersToChamaGroup);
router.post('/admin/chamas/:id/add-member', protect, admin, addMemberToChamaGroup);
router.delete('/admin/chamas/:id/members/:userId', protect, admin, removeMemberFromChamaGroup);
router.post('/admin/chamas/:id/activate', protect, admin, activateChamaGroup);
router.post('/admin/chamas/:id/pause', protect, admin, pauseChamaGroup);
router.post('/admin/chamas/:id/mark-contribution', protect, admin, markContributionPaid);
router.post('/admin/chamas/:id/next-turn', protect, admin, rotateToNextTurn);

// ============ USER ROUTES ============
router.get('/my', protect, getUserChamaGroups);
router.get('/:id', protect, getChamaGroupDetails);
router.get('/:id/eligibility', protect, checkEligibility);
router.get('/:id/redemptions', protect, getRedemptionHistory);
router.post('/:id/contributions/stkpush', protect, initiateChamaContribution);

module.exports = router;
