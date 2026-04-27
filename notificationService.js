const express = require('express');
const { z } = require('zod');
const { PrismaClient } = require('@prisma/client');
const { authenticate, isSales, isManager } = require('../middleware/auth');
const { auditLog } = require('../middleware/errorHandler');
const { autoAssignLead } = require('../services/leadService');
const { createNotification } = require('../services/notificationService');

const router = express.Router();
const prisma = new PrismaClient();

const leadSchema = z.object({
  customerId: z.string().uuid(),
  source: z.enum(['WALK_IN', 'FACEBOOK', 'WEBSITE', 'CALL', 'REFERRAL', 'INSTAGRAM', 'EMAIL', 'OTHER']),
  interestedModel: z.string(),
  vehicleType: z.enum(['ICE', 'EV', 'HEV', 'PHEV']).optional(),
  budgetMin: z.number().optional(),
  budgetMax: z.number().optional(),
  purchaseTimeline: z.string().optional(),
});

const activitySchema = z.object({
  type: z.enum(['CALL_ATTEMPT', 'CALL_CONNECTED', 'WHATSAPP', 'EMAIL_SENT', 'VISIT',
    'TEST_DRIVE_SCHEDULED', 'TEST_DRIVE_COMPLETED', 'QUOTE_SENT',
    'NEGOTIATION', 'STATUS_CHANGE', 'NOTE', 'MANAGER_APPROVAL']),
  notes: z.string(),
});

// GET /api/leads — list with filters
router.get('/', authenticate, isSales, async (req, res, next) => {
  try {
    const { status, assignedToId, source, temp, page = 1, limit = 50 } = req.query;
    const where = {};

    // Sales can only see their own leads; managers see all
    if (req.user.role === 'SALES') where.assignedToId = req.user.id;
    if (status) where.status = status;
    if (assignedToId && req.user.role !== 'SALES') where.assignedToId = assignedToId;
    if (source) where.source = source;
    if (temp) where.temperature = temp;

    const [leads, total] = await Promise.all([
      prisma.lead.findMany({
        where,
        include: {
          customer: true,
          assignedTo: { select: { id: true, name: true } },
          vehicle: { select: { id: true, model: true, color: true, vin: true } },
          _count: { select: { activities: true } },
        },
        orderBy: { lastActivityAt: 'desc' },
        skip: (page - 1) * limit,
        take: parseInt(limit),
      }),
      prisma.lead.count({ where }),
    ]);

    res.json({ leads, total, page: parseInt(page), pages: Math.ceil(total / limit) });
  } catch (err) {
    next(err);
  }
});

// GET /api/leads/:id
router.get('/:id', authenticate, isSales, async (req, res, next) => {
  try {
    const lead = await prisma.lead.findUniqueOrThrow({
      where: { id: req.params.id },
      include: {
        customer: true,
        assignedTo: { select: { id: true, name: true } },
        vehicle: true,
        activities: {
          include: { lead: false },
          orderBy: { createdAt: 'desc' },
        },
        testDrives: true,
        booking: true,
      },
    });
    res.json(lead);
  } catch (err) {
    next(err);
  }
});

// POST /api/leads — create lead
router.post('/', authenticate, isSales, async (req, res, next) => {
  try {
    const data = leadSchema.parse(req.body);

    // Auto-assign based on rules
    const assignedToId = await autoAssignLead(data);

    const lead = await prisma.lead.create({
      data: {
        ...data,
        assignedToId,
        lastActivityAt: new Date(),
      },
      include: { customer: true, assignedTo: { select: { id: true, name: true } } },
    });

    // Log creation activity
    await prisma.leadActivity.create({
      data: {
        leadId: lead.id,
        type: 'STATUS_CHANGE',
        notes: `Lead created from ${data.source}`,
        userId: req.user.id,
      },
    });

    // Notify assigned salesperson
    if (assignedToId) {
      await createNotification(assignedToId, 'LEAD_ALERT',
        'New lead assigned',
        `New ${data.source} lead for ${data.interestedModel}`,
        lead.id, 'Lead'
      );
    }

    await auditLog(req.user.id, 'CREATE', 'Lead', lead.id, null, data, req.ip);
    res.status(201).json(lead);
  } catch (err) {
    next(err);
  }
});

// PUT /api/leads/:id/status — advance the lead stage
router.put('/:id/status', authenticate, isSales, async (req, res, next) => {
  try {
    const { status, lostReason } = z.object({
      status: z.enum(['NEW', 'CONTACTED', 'QUALIFIED', 'TEST_DRIVE', 'NEGOTIATION', 'BOOKED', 'LOST', 'COLD']),
      lostReason: z.string().optional(),
    }).parse(req.body);

    const old = await prisma.lead.findUniqueOrThrow({ where: { id: req.params.id } });

    // Business rule: lost requires reason
    if (status === 'LOST' && !lostReason) {
      return res.status(400).json({ error: 'Lost reason is required' });
    }

    // Business rule: test drive completed → mark HOT
    const temperature = status === 'TEST_DRIVE' ? 'HOT' : old.temperature;

    const lead = await prisma.lead.update({
      where: { id: req.params.id },
      data: {
        status,
        temperature,
        lostReason: lostReason || null,
        lastActivityAt: new Date(),
        ...(status === 'CONTACTED' && !old.firstContactAt ? { firstContactAt: new Date() } : {}),
      },
      include: { customer: true, assignedTo: { select: { id: true, name: true } } },
    });

    await prisma.leadActivity.create({
      data: {
        leadId: lead.id,
        type: 'STATUS_CHANGE',
        notes: `Status changed: ${old.status} → ${status}${lostReason ? ` (${lostReason})` : ''}`,
        userId: req.user.id,
      },
    });

    await auditLog(req.user.id, 'STATUS_CHANGE', 'Lead', lead.id, { status: old.status }, { status }, req.ip);
    res.json(lead);
  } catch (err) {
    next(err);
  }
});

// PUT /api/leads/:id — update lead details
router.put('/:id', authenticate, isSales, async (req, res, next) => {
  try {
    const old = await prisma.lead.findUniqueOrThrow({ where: { id: req.params.id } });
    const data = req.body;

    // Discount > 3% needs manager approval
    if (data.discountPercent > 3 && req.user.role === 'SALES') {
      return res.status(403).json({
        error: 'Discount > 3% requires manager approval',
        requiresApproval: true,
      });
    }

    const lead = await prisma.lead.update({
      where: { id: req.params.id },
      data: { ...data, lastActivityAt: new Date() },
      include: { customer: true, assignedTo: { select: { id: true, name: true } } },
    });

    await auditLog(req.user.id, 'UPDATE', 'Lead', lead.id, old, data, req.ip);
    res.json(lead);
  } catch (err) {
    next(err);
  }
});

// POST /api/leads/:id/activity — log an activity
router.post('/:id/activity', authenticate, isSales, async (req, res, next) => {
  try {
    const data = activitySchema.parse(req.body);
    const activity = await prisma.leadActivity.create({
      data: {
        leadId: req.params.id,
        ...data,
        userId: req.user.id,
      },
    });

    await prisma.lead.update({
      where: { id: req.params.id },
      data: { lastActivityAt: new Date() },
    });

    res.status(201).json(activity);
  } catch (err) {
    next(err);
  }
});

// POST /api/leads/:id/test-drive
router.post('/:id/test-drive', authenticate, isSales, async (req, res, next) => {
  try {
    const { scheduledAt, vehicleId, staffId } = z.object({
      scheduledAt: z.string().datetime(),
      vehicleId: z.string().uuid(),
      staffId: z.string().uuid(),
    }).parse(req.body);

    const testDrive = await prisma.testDrive.create({
      data: {
        leadId: req.params.id,
        scheduledAt: new Date(scheduledAt),
        vehicleId,
        staffId,
      },
    });

    await prisma.lead.update({
      where: { id: req.params.id },
      data: { status: 'TEST_DRIVE', temperature: 'HOT', lastActivityAt: new Date() },
    });

    res.status(201).json(testDrive);
  } catch (err) {
    next(err);
  }
});

// POST /api/leads/:id/approve-discount (manager only)
router.post('/:id/approve-discount', authenticate, isManager, async (req, res, next) => {
  try {
    const lead = await prisma.lead.update({
      where: { id: req.params.id },
      data: {
        discountApproved: true,
        managerApprovalId: req.user.id,
        lastActivityAt: new Date(),
      },
    });

    await prisma.leadActivity.create({
      data: {
        leadId: lead.id,
        type: 'MANAGER_APPROVAL',
        notes: `Discount approved by manager ${req.user.name}`,
        userId: req.user.id,
      },
    });

    res.json({ success: true, lead });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
