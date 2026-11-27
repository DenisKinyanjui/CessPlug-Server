const { generateToken, initiateSTKPushRequest, querySTKPushRequest } = require('../services/mpesa');
const Order = require('../models/Order');
const mongoose = require('mongoose');
const ChamaGroup = require('../models/ChamaGroup');
const ChamaContribution = require('../models/ChamaContribution');
const ChamaPayment = require('../models/ChamaPayment');
const User = require('../models/User');

// Store pending payments in memory (in production, use Redis or database)
const pendingPayments = new Map();

// @desc    Initiate STK Push
// @route   POST /api/mpesa/stkpush
// @access  Private
exports.initiateSTKPush = async (req, res) => {
  try {
    const { phoneNumber, amount, orderId, accountReference } = req.body;

    // Validate required fields
    if (!phoneNumber || !amount || !orderId) {
      return res.status(400).json({
        success: false,
        message: 'Phone number, amount, and order ID are required'
      });
    }

    // Validate phone number format (should start with 254)
    const cleanPhoneNumber = phoneNumber.replace(/[^0-9]/g, '');
    let formattedPhone = cleanPhoneNumber;
    
    if (cleanPhoneNumber.startsWith('0')) {
      formattedPhone = '254' + cleanPhoneNumber.substring(1);
    } else if (cleanPhoneNumber.startsWith('+254')) {
      formattedPhone = cleanPhoneNumber.substring(1);
    } else if (!cleanPhoneNumber.startsWith('254')) {
      return res.status(400).json({
        success: false,
        message: 'Please enter a valid Kenyan phone number'
      });
    }

    // Verify order exists and belongs to user
    const order = await Order.findById(orderId);
    if (!order || order.user._id.toString() !== req.user.id) {
      return res.status(404).json({
        success: false,
        message: 'Order not found or access denied'
      });
    }

    // Check if order is already paid
    if (order.isPaid) {
      return res.status(400).json({
        success: false,
        message: 'Order is already paid'
      });
    }

    // Generate access token
    const token = await generateToken();
    if (!token) {
      return res.status(500).json({
        success: false,
        message: 'Failed to authenticate with M-Pesa'
      });
    }

    // Initiate STK Push
    const stkResponse = await initiateSTKPushRequest({
      token,
      phoneNumber: formattedPhone,
      amount: Math.ceil(amount), // M-Pesa requires whole numbers
      orderId,
      accountReference: accountReference || `Order-${orderId}`
    });

    if (stkResponse.success) {
      // Store pending payment details
      pendingPayments.set(stkResponse.data.CheckoutRequestID, {
        orderId,
        userId: req.user.id,
        amount,
        phoneNumber: formattedPhone,
        timestamp: new Date(),
        status: 'pending'
      });

      // Set timeout to clean up pending payment after 5 minutes
      setTimeout(() => {
        if (pendingPayments.has(stkResponse.data.CheckoutRequestID)) {
          const payment = pendingPayments.get(stkResponse.data.CheckoutRequestID);
          if (payment.status === 'pending') {
            // Update status to failed if still pending after timeout
            pendingPayments.set(stkResponse.data.CheckoutRequestID, {
              ...payment,
              status: 'failed',
              failureReason: 'Payment timeout - no response received'
            });
          }
        }
      }, 5 * 60 * 1000); // 5 minutes

      res.json({
        success: true,
        message: 'STK Push initiated successfully',
        data: {
          checkoutRequestId: stkResponse.data.CheckoutRequestID,
          merchantRequestId: stkResponse.data.MerchantRequestID,
          customerMessage: stkResponse.data.CustomerMessage
        }
      });
    } else {
      res.status(400).json({
        success: false,
        message: stkResponse.message || 'Failed to initiate payment'
      });
    }
  } catch (error) {
    console.error('STK Push error:', error);
    res.status(500).json({
      success: false,
      message: 'Internal server error'
    });
  }
};

const normalizeKenyanPhone = (phoneNumber) => {
  const digits = String(phoneNumber || '').replace(/\D/g, '');
  if (/^(07|01)\d{8}$/.test(digits)) return `254${digits.slice(1)}`;
  if (/^254(7|1)\d{8}$/.test(digits)) return digits;
  return null;
};

const terminalMpesaFailures = new Set(['1', '1032', '1037', '2001']);

const getMpesaFailureReason = (resultCode, description) => {
  switch (String(resultCode)) {
    case '1':
      return 'The M-Pesa account has insufficient funds. Please top up and try again.';
    case '1032':
      return 'The M-Pesa payment was cancelled on your phone.';
    case '1037':
      return 'The M-Pesa prompt timed out before it was completed.';
    case '2001':
      return 'M-Pesa could not authorize the payment. Please check your PIN and try again.';
    default:
      return description || 'The M-Pesa payment was not completed.';
  }
};

const refreshChamaPaymentFromMpesa = async (payment, force = false) => {
  if (
    payment.status !== 'pending' ||
    !payment.checkoutRequestId ||
    (!force && payment.lastStatusQueryAt && Date.now() - payment.lastStatusQueryAt.getTime() < 20000)
  ) {
    return payment;
  }

  const queriedAt = new Date();
  await ChamaPayment.updateOne(
    { _id: payment._id, status: 'pending' },
    { $set: { lastStatusQueryAt: queriedAt } }
  );

  const token = await generateToken();
  if (!token) return payment;

  const result = await querySTKPushRequest({
    token,
    checkoutRequestId: payment.checkoutRequestId
  });
  if (!result.success) return payment;

  const queryResponse = result.data;
  const resultCode = queryResponse?.ResultCode;
  if (resultCode !== undefined && resultCode !== null && terminalMpesaFailures.has(String(resultCode))) {
    const failureReason = getMpesaFailureReason(resultCode);

    await ChamaPayment.updateOne(
      { _id: payment._id, status: 'pending' },
      { $set: { status: 'failed', failureReason } }
    );
    return ChamaPayment.findById(payment._id);
  }

  return payment;
};

exports.cancelChamaPayment = async (req, res) => {
  try {
    let payment = await ChamaPayment.findOne({
      checkoutRequestId: req.params.checkoutRequestId,
      userId: req.user._id
    });

    if (!payment) {
      return res.status(404).json({ success: false, message: 'Chama payment request not found' });
    }

    if (payment.status === 'pending') {
      const cancelRequestedAt = new Date();
      await ChamaPayment.updateOne(
        { _id: payment._id, status: 'pending' },
        { $set: { cancelRequestedAt } }
      );
      payment.cancelRequestedAt = cancelRequestedAt;
      payment = await refreshChamaPaymentFromMpesa(payment, true);
    }

    return res.json({
      success: true,
      message: payment.status === 'failed'
        ? payment.failureReason
        : payment.status === 'completed'
          ? 'M-Pesa confirmed this payment as complete.'
          : 'Cancellation requested. Cancel the M-Pesa prompt on your phone to stop the charge.',
      data: {
        status: payment.status,
        failureReason: payment.failureReason || null,
        mpesaReceiptNumber: payment.mpesaReceiptNumber || null,
        cancelRequestedAt: payment.cancelRequestedAt || null
      }
    });
  } catch (error) {
    console.error('Chama payment cancellation request failed:', error);
    return res.status(500).json({ success: false, message: 'Unable to request payment cancellation' });
  }
};

exports.initiateChamaContribution = async (req, res) => {
  try {
    const { amount, phoneNumber } = req.body;
    const normalizedPhone = normalizeKenyanPhone(phoneNumber);
    const contributionAmount = Number(amount);

    if (!normalizedPhone) {
      return res.status(400).json({ success: false, message: 'Enter a valid Kenyan M-Pesa phone number' });
    }

    const chamaGroup = await ChamaGroup.findById(req.params.id);
    if (!chamaGroup) {
      return res.status(404).json({ success: false, message: 'Chama group not found' });
    }
    if (chamaGroup.status !== 'active') {
      return res.status(400).json({ success: false, message: 'This Chama is not active' });
    }
    if (!chamaGroup.members.some(member => member.userId.toString() === req.user._id.toString())) {
      return res.status(403).json({ success: false, message: 'You are not a member of this Chama' });
    }
    if (!Number.isSafeInteger(contributionAmount) || contributionAmount !== chamaGroup.weeklyContribution) {
      return res.status(400).json({
        success: false,
        message: `The contribution for this week is KSh ${chamaGroup.weeklyContribution}`
      });
    }

    const existingContribution = await ChamaContribution.findOne({
      userId: req.user._id,
      chamaGroupId: chamaGroup._id,
      weekNumber: chamaGroup.currentWeek,
      paid: true
    });
    if (existingContribution) {
      return res.status(409).json({ success: false, message: 'Your contribution for this week is already paid' });
    }

    const existingPayment = await ChamaPayment.findOne({
      userId: req.user._id,
      chamaGroupId: chamaGroup._id,
      weekNumber: chamaGroup.currentWeek,
      status: 'pending'
    });
    if (existingPayment) {
      return res.status(409).json({
        success: false,
        message: 'A payment for this week is already pending. Check its status before trying again.',
        data: {
          checkoutRequestId: existingPayment.checkoutRequestId,
          status: existingPayment.status
        }
      });
    }

    const payment = await ChamaPayment.create({
      userId: req.user._id,
      chamaGroupId: chamaGroup._id,
      weekNumber: chamaGroup.currentWeek,
      amount: contributionAmount,
      phoneNumber: normalizedPhone
    });

    const token = await generateToken();
    if (!token) {
      payment.status = 'failed';
      payment.failureReason = 'Could not authenticate with M-Pesa';
      await payment.save();
      return res.status(502).json({ success: false, message: payment.failureReason });
    }

    const stkResponse = await initiateSTKPushRequest({
      token,
      phoneNumber: normalizedPhone,
      amount: contributionAmount,
      orderId: `Chama-${chamaGroup._id}-Week-${chamaGroup.currentWeek}`,
      accountReference: `Chama-${chamaGroup._id.toString().slice(-8)}`,
      transactionDesc: `Chama contribution week ${chamaGroup.currentWeek}`
    });

    if (!stkResponse.success) {
      payment.status = 'failed';
      payment.failureReason = stkResponse.message || 'M-Pesa could not start the payment';
      await payment.save();
      return res.status(502).json({ success: false, message: payment.failureReason });
    }

    payment.checkoutRequestId = stkResponse.data.CheckoutRequestID;
    payment.merchantRequestId = stkResponse.data.MerchantRequestID;
    await payment.save();

    return res.status(202).json({
      success: true,
      message: stkResponse.data.CustomerMessage || 'Check your phone and enter your M-Pesa PIN.',
      data: {
        checkoutRequestId: payment.checkoutRequestId,
        status: payment.status,
        amount: payment.amount
      }
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: 'A contribution payment is already being processed for this week'
      });
    }
    console.error('Chama contribution STK Push error:', error);
    return res.status(500).json({ success: false, message: 'Unable to start the contribution payment' });
  }
};

// @desc    Handle M-Pesa callback
// @route   POST /api/mpesa/callback
// @access  Public (M-Pesa service)
exports.handleMpesaCallback = async (req, res) => {
  try {
    const stkCallback = req.body?.Body?.stkCallback;
    if (!stkCallback?.CheckoutRequestID) {
      return res.status(200).json({ ResultCode: 0, ResultDesc: 'Callback received' });
    }

    const {
      MerchantRequestID,
      CheckoutRequestID,
      ResultCode,
      ResultDesc,
      CallbackMetadata
    } = stkCallback;

    const chamaPayment = await ChamaPayment.findOne({ checkoutRequestId: CheckoutRequestID });
    if (chamaPayment) {
      if (chamaPayment.merchantRequestId !== MerchantRequestID || chamaPayment.status !== 'pending') {
        return res.status(200).json({ ResultCode: 0, ResultDesc: 'Callback already handled' });
      }

      if (ResultCode !== 0) {
        await ChamaPayment.updateOne(
          { _id: chamaPayment._id, status: 'pending' },
          { $set: { status: 'failed', failureReason: getMpesaFailureReason(ResultCode, ResultDesc) } }
        );
        return res.status(200).json({ ResultCode: 0, ResultDesc: 'Callback received' });
      }

      const metadata = Object.fromEntries(
        (CallbackMetadata?.Item || []).map(item => [item.Name, item.Value])
      );
      const callbackPhone = normalizeKenyanPhone(metadata.PhoneNumber);
      const receipt = String(metadata.MpesaReceiptNumber || '').trim();
      const callbackAmount = Number(metadata.Amount);

      if (
        !receipt ||
        !callbackPhone ||
        callbackPhone !== chamaPayment.phoneNumber ||
        !Number.isFinite(callbackAmount) ||
        callbackAmount !== chamaPayment.amount
      ) {
        console.error('M-Pesa Chama callback did not match its stored payment request');
        return res.status(200).json({ ResultCode: 0, ResultDesc: 'Callback details rejected' });
      }

      const session = await mongoose.startSession();
      try {
        await session.withTransaction(async () => {
          const currentPayment = await ChamaPayment.findOne({
            _id: chamaPayment._id,
            status: 'pending',
            checkoutRequestId: CheckoutRequestID,
            merchantRequestId: MerchantRequestID
          }).session(session);
          if (!currentPayment) return;

          const existingContribution = await ChamaContribution.findOne({
            userId: currentPayment.userId,
            chamaGroupId: currentPayment.chamaGroupId,
            weekNumber: currentPayment.weekNumber
          }).session(session);

          if (existingContribution?.paid) {
            currentPayment.status = 'failed';
            currentPayment.failureReason = 'This week’s contribution has already been recorded';
            await currentPayment.save({ session });
            return;
          }

          if (existingContribution) {
            existingContribution.amount = currentPayment.amount;
            existingContribution.paid = true;
            existingContribution.paidAt = new Date();
            existingContribution.paymentMethod = 'mpesa';
            existingContribution.transactionId = receipt;
            existingContribution.notes = `M-Pesa checkout ${CheckoutRequestID}`;
            await existingContribution.save({ session });
          } else {
            await ChamaContribution.create([{
              userId: currentPayment.userId,
              chamaGroupId: currentPayment.chamaGroupId,
              weekNumber: currentPayment.weekNumber,
              amount: currentPayment.amount,
              paid: true,
              paidAt: new Date(),
              paymentMethod: 'mpesa',
              transactionId: receipt,
              notes: `M-Pesa checkout ${CheckoutRequestID}`
            }], { session });
          }

          currentPayment.status = 'completed';
          currentPayment.mpesaReceiptNumber = receipt;
          currentPayment.transactionDate = metadata.TransactionDate
            ? String(metadata.TransactionDate)
            : undefined;
          currentPayment.completedAt = new Date();
          await currentPayment.save({ session });

          const user = await User.findById(currentPayment.userId).session(session);
          const defaulter = user?.chamaDefaulterGroups?.find(entry =>
            entry.chamaGroupId.toString() === currentPayment.chamaGroupId.toString() && !entry.resolvedAt
          );
          if (defaulter) {
            defaulter.resolvedAt = new Date();
            user.isChamaDefaulter = user.chamaDefaulterGroups.some(entry => !entry.resolvedAt);
            await user.save({ session });
          }
        });
      } finally {
        await session.endSession();
      }

      return res.status(200).json({ ResultCode: 0, ResultDesc: 'Success' });
    }

    // Find pending payment
    const pendingPayment = pendingPayments.get(CheckoutRequestID);
    
    if (!pendingPayment) {
      console.log('No pending payment found for CheckoutRequestID:', CheckoutRequestID);
      return res.status(200).json({ ResultCode: 0, ResultDesc: 'Success' });
    }

    if (ResultCode === 0) {
      // Payment successful
      console.log('Payment successful for CheckoutRequestID:', CheckoutRequestID);

      // Extract payment details
      let mpesaReceiptNumber = '';
      let transactionDate = '';
      let phoneNumber = '';
      let amount = 0;

      if (CallbackMetadata && CallbackMetadata.Item) {
        CallbackMetadata.Item.forEach(item => {
          switch (item.Name) {
            case 'MpesaReceiptNumber':
              mpesaReceiptNumber = item.Value;
              break;
            case 'TransactionDate':
              transactionDate = item.Value;
              break;
            case 'PhoneNumber':
              phoneNumber = item.Value;
              break;
            case 'Amount':
              amount = item.Value;
              break;
          }
        });
      }

      // Update pending payment status
      pendingPayments.set(CheckoutRequestID, {
        ...pendingPayment,
        status: 'completed',
        mpesaReceiptNumber,
        transactionDate,
        completedAt: new Date()
      });

      // Update order status in database
      const order = await Order.findById(pendingPayment.orderId);
      if (order) {
        order.isPaid = true;
        order.paidAt = new Date();
        order.status = 'processing';
        order.paymentResult = {
          id: mpesaReceiptNumber,
          status: 'completed',
          update_time: transactionDate || new Date().toISOString(),
          email_address: ''
        };
        await order.save();
        console.log(`Order ${pendingPayment.orderId} updated to paid`);
      }

    } else {
      // Payment failed
      console.log('Payment failed for CheckoutRequestID:', CheckoutRequestID, 'Reason:', ResultDesc);
      
      // Update pending payment status
      pendingPayments.set(CheckoutRequestID, {
        ...pendingPayment,
        status: 'failed',
        failureReason: ResultDesc,
        failedAt: new Date()
      });
    }

    res.status(200).json({ ResultCode: 0, ResultDesc: 'Success' });

  } catch (error) {
    console.error('M-Pesa callback error:', error);
    res.status(200).json({
      ResultCode: 1,
      ResultDesc: 'Failed to process callback'
    });
  }
};

// @desc    Check payment status
// @route   GET /api/mpesa/payment-status/:checkoutRequestId
// @access  Private
exports.checkPaymentStatus = async (req, res) => {
  try {
    const { checkoutRequestId } = req.params;

    let chamaPayment = await ChamaPayment.findOne({
      checkoutRequestId,
      userId: req.user._id
    });
    if (chamaPayment) {
      chamaPayment = await refreshChamaPaymentFromMpesa(chamaPayment);
      return res.json({
        success: true,
        data: {
          status: chamaPayment.status,
          orderId: null,
          chamaGroupId: chamaPayment.chamaGroupId,
          amount: chamaPayment.amount,
          phoneNumber: chamaPayment.phoneNumber,
          mpesaReceiptNumber: chamaPayment.mpesaReceiptNumber || null,
          transactionDate: chamaPayment.transactionDate || null,
          failureReason: chamaPayment.failureReason || null,
          cancellationRequested: Boolean(chamaPayment.cancelRequestedAt),
          timestamp: chamaPayment.createdAt,
          completedAt: chamaPayment.completedAt || null
        }
      });
    }
    
    const pendingPayment = pendingPayments.get(checkoutRequestId);
    
    if (!pendingPayment) {
      return res.status(404).json({
        success: false,
        message: 'Payment request not found or expired'
      });
    }

    // Verify the payment belongs to the requesting user
    if (pendingPayment.userId !== req.user.id) {
      return res.status(403).json({
        success: false,
        message: 'Access denied'
      });
    }

    res.json({
      success: true,
      data: {
        status: pendingPayment.status,
        orderId: pendingPayment.orderId,
        amount: pendingPayment.amount,
        phoneNumber: pendingPayment.phoneNumber,
        mpesaReceiptNumber: pendingPayment.mpesaReceiptNumber || null,
        transactionDate: pendingPayment.transactionDate || null,
        failureReason: pendingPayment.failureReason || null,
        timestamp: pendingPayment.timestamp,
        completedAt: pendingPayment.completedAt || null,
        failedAt: pendingPayment.failedAt || null
      }
    });

  } catch (error) {
    console.error('Check payment status error:', error);
    res.status(500).json({
      success: false,
      message: 'Internal server error'
    });
  }
};

// @desc    Get all pending payments (for debugging - admin only)
// @route   GET /api/mpesa/pending-payments
// @access  Private/Admin
exports.getPendingPayments = async (req, res) => {
  try {
    const payments = Array.from(pendingPayments.entries()).map(([checkoutRequestId, payment]) => ({
      checkoutRequestId,
      ...payment
    }));

    res.json({
      success: true,
      data: { payments },
      count: payments.length
    });
  } catch (error) {
    console.error('Get pending payments error:', error);
    res.status(500).json({
      success: false,
      message: 'Internal server error'
    });
  }
};