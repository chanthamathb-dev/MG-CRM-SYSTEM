// ─── BOOKINGS ────────────────────────────────────────────────────────────────
const express = require('express');
const { z } = require('zod');
const { PrismaClient } = require('@prisma/client');
const { authenticate, isSales, isManager, isService } = require('../middleware/auth');

const router = express.Router();
const prisma = new PrismaClient();

const bookingSchema = z.object({
  leadId: z.string().uuid(),
  vehicleId: z.string().uuid(),
  customerId: z.string().uuid(),
  bookingAmount: z.number().positive(),
  finalPrice: z.number().positive(),
  discountAmount: z.number().min(0).default(0),
  paymentType: z.enum(['CASH', 'FINANCING', 'LEASE', 'MIXED']),
  deliveryEta: z.string().datetime().optional(),
});

// POST /api/bookings
router.post('/', authenticate, isSales, async (req, res, next) => {
  try {
    const data = bookingSchema.parse(req.body);

    // Verify lead has discount approved if applicable
    const lead = await prisma.lead.findUniqueOrThrow({ where: { id: data.leadId } });
    const discountPct = ((data.finalPrice - data.discountAmount) / data.finalPrice) * 100;

    if (discountPct > 3 && !lead.discountApproved) {
      return res.status(403).json({ error: 'Manager must approve discount first' });
    }

    // Reserve vehicle & create booking in transaction
    const booking = await prisma.$transaction(async (tx) => {
      const vehicle = await tx.vehicle.findFirst({
        where: { id: data.vehicleId, status: 'AVAILABLE' },
      });

      if (!vehicle) {
        throw new Error('Vehicle is no longer available');
      }

      await tx.vehicle.update({
        where: { id: data.vehicleId },
        data: { status: 'RESERVED' },
      });

      await tx.lead.update({
        where: { id: data.leadId },
        data: { status: 'BOOKED', lastActivityAt: new Date() },
      });

      return tx.salesBooking.create({
        data: { ...data, deliveryEta: data.deliveryEta ? new Date(data.deliveryEta) : null },
        include: { customer: true, vehicle: true, lead: true },
      });
    });

    res.status(201).json(booking);
  } catch (err) {
    next(err);
  }
});

// GET /api/bookings
router.get('/', authenticate, isSales, async (req, res, next) => {
  try {
    const { status } = req.query;
    const bookings = await prisma.salesBooking.findMany({
      where: status ? { status } : {},
      include: {
        customer: true,
        vehicle: true,
        lead: { include: { assignedTo: { select: { name: true } } } },
      },
      orderBy: { createdAt: 'desc' },
    });
    res.json(bookings);
  } catch (err) {
    next(err);
  }
});

// PUT /api/bookings/:id/delivery
router.put('/:id/delivery', authenticate, isSales, async (req, res, next) => {
  try {
    const { paymentCleared, insuranceArranged, registrationDone, pdiCompleted } = req.body;

    const booking = await prisma.salesBooking.update({
      where: { id: req.params.id },
      data: {
        paymentCleared: paymentCleared ?? undefined,
        insuranceArranged: insuranceArranged ?? undefined,
        registrationDone: registrationDone ?? undefined,
        pdiCompleted: pdiCompleted ?? undefined,
      },
    });

    // Auto-complete if all checks done
    if (booking.paymentCleared && booking.insuranceArranged &&
        booking.registrationDone && booking.pdiCompleted) {

      await prisma.$transaction(async (tx) => {
        await tx.salesBooking.update({
          where: { id: booking.id },
          data: { status: 'DELIVERED', deliveredAt: new Date() },
        });

        await tx.vehicle.update({
          where: { id: booking.vehicleId },
          data: { status: 'DELIVERED' },
        });
      });
    }

    res.json({ success: true, booking });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
