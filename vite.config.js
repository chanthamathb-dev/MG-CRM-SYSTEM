const { PrismaClient } = require('@prisma/client')
const bcrypt = require('bcryptjs')

const prisma = new PrismaClient()

async function main() {
  console.log('🌱 Seeding database...')

  // ── Users ────────────────────────────────────────────────────────────────
  const passwordHash = await bcrypt.hash('password123', 12)

  const admin = await prisma.user.upsert({
    where: { email: 'admin@dealership.la' },
    update: {},
    create: {
      name: 'Admin User',
      email: 'admin@dealership.la',
      password: passwordHash,
      role: 'ADMIN',
    },
  })

  const manager = await prisma.user.upsert({
    where: { email: 'manager@dealership.la' },
    update: {},
    create: {
      name: 'Sales Manager',
      email: 'manager@dealership.la',
      password: passwordHash,
      role: 'MANAGER',
    },
  })

  const salesEV = await prisma.user.upsert({
    where: { email: 'ev-sales@dealership.la' },
    update: {},
    create: {
      name: 'Khamphone Vilay',
      email: 'ev-sales@dealership.la',
      password: passwordHash,
      role: 'SALES',
      team: 'EV',
    },
  })

  const salesICE = await prisma.user.upsert({
    where: { email: 'ice-sales@dealership.la' },
    update: {},
    create: {
      name: 'Bounmy Phommasack',
      email: 'ice-sales@dealership.la',
      password: passwordHash,
      role: 'SALES',
      team: 'ICE',
    },
  })

  const technician = await prisma.user.upsert({
    where: { email: 'tech@dealership.la' },
    update: {},
    create: {
      name: 'Khamphan Souksavath',
      email: 'tech@dealership.la',
      password: passwordHash,
      role: 'SERVICE',
    },
  })

  console.log('✅ Users created')

  // ── Vehicles ─────────────────────────────────────────────────────────────
  const vehicles = await Promise.all([
    prisma.vehicle.upsert({
      where: { vin: 'LGXCE40B7PE048923' },
      update: {},
      create: {
        vin: 'LGXCE40B7PE048923',
        model: 'BYD Atto 3',
        variant: 'Premium',
        color: 'Aurora White',
        year: 2024,
        vehicleType: 'EV',
        price: 420_000_000,
        costPrice: 380_000_000,
        status: 'AVAILABLE',
        stockAge: 15,
      },
    }),
    prisma.vehicle.upsert({
      where: { vin: 'LSGBF52H5NE012341' },
      update: {},
      create: {
        vin: 'LSGBF52H5NE012341',
        model: 'Toyota Hilux Revo',
        variant: 'Double Cab 2.8 4×4',
        color: 'White',
        year: 2024,
        vehicleType: 'ICE',
        price: 280_000_000,
        costPrice: 250_000_000,
        status: 'AVAILABLE',
        stockAge: 12,
      },
    }),
    prisma.vehicle.upsert({
      where: { vin: 'MRHFM8820PE019823' },
      update: {},
      create: {
        vin: 'MRHFM8820PE019823',
        model: 'Toyota Fortuner',
        variant: '2.8 AT 4WD',
        color: 'Silver Metallic',
        year: 2024,
        vehicleType: 'ICE',
        price: 460_000_000,
        costPrice: 415_000_000,
        status: 'AVAILABLE',
        stockAge: 67, // This should trigger aging alert
      },
    }),
  ])

  console.log('✅ Vehicles created')

  // ── Customers ─────────────────────────────────────────────────────────────
  const c1 = await prisma.customer.upsert({
    where: { phone: '+85620551234' },
    update: {},
    create: {
      name: 'Somchai Kounthong',
      phone: '+85620551234',
      email: 'somchai@example.la',
      location: 'Vientiane',
    },
  })

  const c2 = await prisma.customer.upsert({
    where: { phone: '+85620773489' },
    update: {},
    create: {
      name: 'Naly Vongkhamphanh',
      phone: '+85620773489',
      location: 'Vientiane',
    },
  })

  console.log('✅ Customers created')

  // ── Parts ─────────────────────────────────────────────────────────────────
  await Promise.all([
    prisma.part.upsert({
      where: { partNumber: 'TY-OIL-5W30-4L' },
      update: {},
      create: {
        partNumber: 'TY-OIL-5W30-4L',
        name: 'Engine Oil 5W-30 4L',
        category: 'Lubricants',
        stockQty: 45,
        minStock: 20,
        unitPrice: 120_000,
        costPrice: 90_000,
        supplier: 'Toyota Parts',
        location: 'A-12',
      },
    }),
    prisma.part.upsert({
      where: { partNumber: 'TY-BRAKE-PAD-F' },
      update: {},
      create: {
        partNumber: 'TY-BRAKE-PAD-F',
        name: 'Front Brake Pads Set',
        category: 'Brakes',
        stockQty: 4, // Low stock!
        minStock: 10,
        unitPrice: 850_000,
        costPrice: 650_000,
        supplier: 'Toyota Parts',
        location: 'B-05',
      },
    }),
    prisma.part.upsert({
      where: { partNumber: 'BYD-BAT-COOLANT' },
      update: {},
      create: {
        partNumber: 'BYD-BAT-COOLANT',
        name: 'BYD Battery Coolant 1L',
        category: 'EV Consumables',
        stockQty: 8,
        minStock: 5,
        unitPrice: 320_000,
        costPrice: 240_000,
        supplier: 'BYD Parts LA',
        location: 'C-01',
      },
    }),
  ])

  console.log('✅ Parts created')

  // ── Sample Lead ────────────────────────────────────────────────────────────
  const lead = await prisma.lead.create({
    data: {
      customerId: c1.id,
      source: 'FACEBOOK',
      interestedModel: 'BYD Atto 3',
      vehicleType: 'EV',
      budgetMin: 400_000_000,
      budgetMax: 450_000_000,
      purchaseTimeline: '1 month',
      status: 'QUALIFIED',
      temperature: 'HOT',
      assignedToId: salesEV.id,
      budgetConfirmed: true,
      isDecisionMaker: true,
      firstContactAt: new Date(Date.now() - 10 * 60 * 1000), // 10 min after creation → KPI met
      lastActivityAt: new Date(),
    },
  })

  await prisma.leadActivity.create({
    data: {
      leadId: lead.id,
      type: 'CALL_CONNECTED',
      notes: 'Customer confirmed budget and is ready for test drive. Very interested.',
      userId: salesEV.id,
    },
  })

  console.log('✅ Sample lead created')
  console.log('\n🎉 Seed complete!')
  console.log('\n📋 Login credentials:')
  console.log('  Admin:   admin@dealership.la / password123')
  console.log('  Manager: manager@dealership.la / password123')
  console.log('  Sales:   ev-sales@dealership.la / password123')
  console.log('  Tech:    tech@dealership.la / password123')
}

main()
  .catch((e) => { console.error(e); process.exit(1) })
  .finally(() => prisma.$disconnect())
