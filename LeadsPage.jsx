generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

// ─── USERS & ROLES ───────────────────────────────────────────────────────────

model User {
  id        String   @id @default(uuid())
  name      String
  email     String   @unique
  password  String
  role      Role     @default(SALES)
  team      String?  // "EV", "ICE", "Service", etc.
  isActive  Boolean  @default(true)
  createdAt DateTime @default(now())

  assignedLeads   Lead[]         @relation("AssignedLeads")
  serviceJobs     ServiceJob[]   @relation("TechnicianJobs")
  notifications   Notification[]
  auditLogs       AuditLog[]
}

enum Role {
  ADMIN
  MANAGER
  SALES
  SERVICE
  BODY_PAINT
}

// ─── CUSTOMERS ───────────────────────────────────────────────────────────────

model Customer {
  id        String   @id @default(uuid())
  name      String
  phone     String   @unique
  email     String?
  location  String
  notes     String?
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt

  leads         Lead[]
  serviceJobs   ServiceJob[]
  bodyPaintJobs BodyPaintJob[]
  bookings      SalesBooking[]
}

// ─── VEHICLES / INVENTORY ────────────────────────────────────────────────────

model Vehicle {
  id            String        @id @default(uuid())
  vin           String        @unique
  model         String
  variant       String?
  color         String
  year          Int
  vehicleType   VehicleType   @default(ICE)
  price         Float
  costPrice     Float
  status        VehicleStatus @default(AVAILABLE)
  stockAge      Int           @default(0)  // days in stock
  stockEntryDate DateTime     @default(now())
  location      String?       // showroom, warehouse, etc.
  notes         String?
  createdAt     DateTime      @default(now())
  updatedAt     DateTime      @updatedAt

  bookings    SalesBooking[]
  serviceJobs ServiceJob[]
  leads       Lead[]
}

enum VehicleType {
  ICE
  EV
  HEV
  PHEV
}

enum VehicleStatus {
  AVAILABLE
  RESERVED
  DELIVERED
  SERVICE
}

// ─── LEADS ───────────────────────────────────────────────────────────────────

model Lead {
  id               String       @id @default(uuid())
  customerId       String
  customer         Customer     @relation(fields: [customerId], references: [id])
  source           LeadSource
  interestedModel  String
  vehicleType      VehicleType  @default(ICE)
  budgetMin        Float?
  budgetMax        Float?
  purchaseTimeline String?      // "1 month", "3 months", etc.
  status           LeadStatus   @default(NEW)
  temperature      LeadTemp     @default(WARM)
  assignedToId     String?
  assignedTo       User?        @relation("AssignedLeads", fields: [assignedToId], references: [id])
  vehicleId        String?
  vehicle          Vehicle?     @relation(fields: [vehicleId], references: [id])

  // Qualification fields
  budgetConfirmed  Boolean   @default(false)
  financingNeeded  Boolean   @default(false)
  tradeIn          Boolean   @default(false)
  isDecisionMaker  Boolean   @default(false)

  // Tracking
  firstContactAt   DateTime?
  lastActivityAt   DateTime  @default(now())
  lostReason       String?
  discountApproved Boolean   @default(false)
  managerApprovalId String?

  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt

  activities  LeadActivity[]
  testDrives  TestDrive[]
  booking     SalesBooking?
}

enum LeadSource {
  WALK_IN
  FACEBOOK
  WEBSITE
  CALL
  REFERRAL
  INSTAGRAM
  EMAIL
  OTHER
}

enum LeadStatus {
  NEW
  CONTACTED
  QUALIFIED
  TEST_DRIVE
  NEGOTIATION
  BOOKED
  LOST
  COLD
}

enum LeadTemp {
  HOT
  WARM
  COLD
}

model LeadActivity {
  id        String       @id @default(uuid())
  leadId    String
  lead      Lead         @relation(fields: [leadId], references: [id])
  type      ActivityType
  notes     String
  userId    String
  createdAt DateTime     @default(now())
}

enum ActivityType {
  CALL_ATTEMPT
  CALL_CONNECTED
  WHATSAPP
  EMAIL_SENT
  VISIT
  TEST_DRIVE_SCHEDULED
  TEST_DRIVE_COMPLETED
  QUOTE_SENT
  NEGOTIATION
  STATUS_CHANGE
  NOTE
  MANAGER_APPROVAL
}

model TestDrive {
  id            String    @id @default(uuid())
  leadId        String
  lead          Lead      @relation(fields: [leadId], references: [id])
  scheduledAt   DateTime
  completedAt   DateTime?
  staffId       String
  vehicleId     String
  feedback      String?
  rating        Int?      // 1-5
  followUpDone  Boolean   @default(false)
  createdAt     DateTime  @default(now())
}

// ─── BOOKINGS ────────────────────────────────────────────────────────────────

model SalesBooking {
  id              String        @id @default(uuid())
  bookingNumber   String        @unique @default(cuid())
  leadId          String        @unique
  lead            Lead          @relation(fields: [leadId], references: [id])
  customerId      String
  customer        Customer      @relation(fields: [customerId], references: [id])
  vehicleId       String
  vehicle         Vehicle       @relation(fields: [vehicleId], references: [id])
  bookingAmount   Float
  finalPrice      Float
  discountAmount  Float         @default(0)
  paymentType     PaymentType
  status          BookingStatus @default(BOOKING_PLACED)
  deliveryEta     DateTime?
  deliveredAt     DateTime?

  // Pre-delivery checklist
  paymentCleared    Boolean @default(false)
  insuranceArranged Boolean @default(false)
  registrationDone  Boolean @default(false)
  pdiCompleted      Boolean @default(false)

  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt
}

enum PaymentType {
  CASH
  FINANCING
  LEASE
  MIXED
}

enum BookingStatus {
  BOOKING_PLACED
  PAYMENT_PENDING
  PAYMENT_CLEARED
  PRE_DELIVERY
  DELIVERED
  CANCELLED
}

// ─── SERVICE ─────────────────────────────────────────────────────────────────

model ServiceJob {
  id            String        @id @default(uuid())
  jobNumber     String        @unique @default(cuid())
  customerId    String
  customer      Customer      @relation(fields: [customerId], references: [id])
  vehicleId     String
  vehicle       Vehicle       @relation(fields: [vehicleId], references: [id])
  technicianId  String?
  technician    User?         @relation("TechnicianJobs", fields: [technicianId], references: [id])
  serviceType   ServiceType
  status        ServiceStatus @default(SCHEDULED)
  mileage       Int?
  complaint     String
  diagnosis     String?
  totalCost     Float         @default(0)
  laborCost     Float         @default(0)
  partsCost     Float         @default(0)
  scheduledAt   DateTime
  checkedInAt   DateTime?
  completedAt   DateTime?
  deliveredAt   DateTime?
  followUpSent  Boolean       @default(false)
  feedbackScore Int?

  partsUsed   ServicePart[]
  checkInPhotos String[]     @default([])

  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt
}

enum ServiceType {
  PERIODIC_MAINTENANCE
  REPAIR
  WARRANTY
  RECALL
  BODY_PAINT
  DETAILING
  INSPECTION
  OTHER
}

enum ServiceStatus {
  SCHEDULED
  CHECKED_IN
  DIAGNOSING
  AWAITING_PARTS
  IN_PROGRESS
  QUALITY_CHECK
  COMPLETED
  DELIVERED
}

// ─── PARTS ───────────────────────────────────────────────────────────────────

model Part {
  id          String   @id @default(uuid())
  partNumber  String   @unique
  name        String
  category    String
  stockQty    Int      @default(0)
  minStock    Int      @default(5)
  unitPrice   Float
  costPrice   Float
  supplier    String?
  location    String?  // shelf/bin location
  updatedAt   DateTime @updatedAt
  createdAt   DateTime @default(now())

  serviceUsage ServicePart[]
}

model ServicePart {
  id         String     @id @default(uuid())
  serviceId  String
  service    ServiceJob @relation(fields: [serviceId], references: [id])
  partId     String
  part       Part       @relation(fields: [partId], references: [id])
  quantity   Int
  unitPrice  Float
  createdAt  DateTime   @default(now())
}

// ─── BODY & PAINT ────────────────────────────────────────────────────────────

model BodyPaintJob {
  id               String          @id @default(uuid())
  jobNumber        String          @unique @default(cuid())
  customerId       String
  customer         Customer        @relation(fields: [customerId], references: [id])
  vehicleReg       String
  vehicleModel     String
  accidentDate     DateTime?
  insuranceCompany String?
  claimNumber      String?
  status           BodyPaintStatus @default(INTAKE)
  estimatedCost    Float?
  approvedCost     Float?
  finalCost        Float?
  photos           String[]        @default([])
  repairNotes      String?
  delayAlertSent   Boolean         @default(false)
  intakeAt         DateTime        @default(now())
  approvedAt       DateTime?
  completedAt      DateTime?
  deliveredAt      DateTime?
  createdAt        DateTime        @default(now())
  updatedAt        DateTime        @updatedAt
}

enum BodyPaintStatus {
  INTAKE
  ASSESSMENT
  AWAITING_INSURANCE
  INSURANCE_APPROVED
  IN_REPAIR
  PAINTING
  QUALITY_CHECK
  COMPLETED
  DELIVERED
}

// ─── NOTIFICATIONS & AUDIT ────────────────────────────────────────────────────

model Notification {
  id        String           @id @default(uuid())
  userId    String
  user      User             @relation(fields: [userId], references: [id])
  type      NotificationType
  title     String
  message   String
  entityId  String?
  entityType String?
  isRead    Boolean          @default(false)
  createdAt DateTime         @default(now())
}

enum NotificationType {
  LEAD_ALERT
  FOLLOW_UP_REMINDER
  MANAGER_APPROVAL
  SERVICE_REMINDER
  INVENTORY_ALERT
  BODY_PAINT_DELAY
  GENERAL
}

model AuditLog {
  id         String   @id @default(uuid())
  userId     String
  user       User     @relation(fields: [userId], references: [id])
  action     String
  entityType String
  entityId   String
  oldValue   Json?
  newValue   Json?
  ipAddress  String?
  createdAt  DateTime @default(now())
}
