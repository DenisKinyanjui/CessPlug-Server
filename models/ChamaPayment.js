const mongoose = require('mongoose');

const chamaPaymentSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  chamaGroupId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'ChamaGroup',
    required: true
  },
  weekNumber: {
    type: Number,
    required: true,
    min: 1,
    max: 10
  },
  amount: {
    type: Number,
    required: true,
    min: 1
  },
  phoneNumber: {
    type: String,
    required: true
  },
  status: {
    type: String,
    enum: ['pending', 'completed', 'failed'],
    default: 'pending'
  },
  checkoutRequestId: {
    type: String,
    sparse: true
  },
  merchantRequestId: {
    type: String
  },
  mpesaReceiptNumber: {
    type: String
  },
  transactionDate: {
    type: String
  },
  failureReason: {
    type: String
  },
  lastStatusQueryAt: {
    type: Date
  },
  cancelRequestedAt: {
    type: Date
  },
  completedAt: {
    type: Date
  }
}, {
  timestamps: true
});

chamaPaymentSchema.index({ checkoutRequestId: 1 }, { unique: true, sparse: true });
chamaPaymentSchema.index({ mpesaReceiptNumber: 1 }, { unique: true, sparse: true });
chamaPaymentSchema.index(
  { userId: 1, chamaGroupId: 1, weekNumber: 1 },
  { unique: true, partialFilterExpression: { status: 'pending' } }
);
chamaPaymentSchema.index({ userId: 1, chamaGroupId: 1, createdAt: -1 });

module.exports = mongoose.model('ChamaPayment', chamaPaymentSchema);
