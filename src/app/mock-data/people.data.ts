import type { BloodGroup, Doctor, FamilyMember, Gender, Patient, User } from '@models';
import { at, dobForAge, minutesAgo } from './mock-time';

/** Demo login credentials, shown on the login page. Prototype only. */
export const DEMO_PASSWORD = 'Demo@123';

export const DEMO_ACCOUNTS = [
  { role: 'patient', userId: 'u-p1', email: 'patient@mediease.demo', password: DEMO_PASSWORD },
  { role: 'doctor', userId: 'u-d1', email: 'doctor@mediease.demo', password: DEMO_PASSWORD },
  { role: 'admin', userId: 'u-admin', email: 'admin@mediease.demo', password: DEMO_PASSWORD },
] as const;

const phone = (n: number): string => `+91 00000 ${n}`;
const emailFor = (name: string): string =>
  `${name.replace(/^Dr\.\s*/, '').toLowerCase().replace(/[^a-z ]/g, '').trim().replace(/\s+/g, '.')}@example.com`;

// ---- Patients --------------------------------------------------------------------

interface PatientInput {
  name: string;
  gender: Gender;
  age: number;
  city: string;
  address?: string;
  blood?: BloodGroup;
  heightCm?: number;
  weightKg?: number;
  allergies?: string[];
  conditions?: string[];
  meds?: string[];
  joinedDaysAgo: number;
}

const PATIENTS: PatientInput[] = [
  {
    name: 'Rohan Mehta', gender: 'male', age: 34, city: 'Bengaluru', address: '42, 5th Cross, HAL 2nd Stage, Indiranagar',
    blood: 'O+', heightCm: 176, weightKg: 78, allergies: ['Penicillin'], conditions: ['Mild asthma'],
    meds: ['Salbutamol inhaler (as needed)'], joinedDaysAgo: 400,
  },
  { name: 'Aisha Khan', gender: 'female', age: 29, city: 'Mumbai', blood: 'B+', heightCm: 162, weightKg: 58, conditions: ['PCOS'], joinedDaysAgo: 320 },
  {
    name: 'Gopal Iyer', gender: 'male', age: 61, city: 'Chennai', blood: 'A+', heightCm: 168, weightKg: 74,
    conditions: ['Type 2 diabetes', 'High blood pressure'], meds: ['Metformin 500 mg', 'Amlodipine 5 mg'], joinedDaysAgo: 290,
  },
  { name: 'Pallavi Sharma', gender: 'female', age: 41, city: 'New Delhi', blood: 'AB+', allergies: ['Dust'], conditions: ['Migraine'], joinedDaysAgo: 260 },
  { name: 'Arvind Kumar', gender: 'male', age: 38, city: 'Hyderabad', blood: 'O-', heightCm: 172, weightKg: 85, conditions: ['Acid reflux'], joinedDaysAgo: 240 },
  {
    name: 'Sunita Pawar', gender: 'female', age: 55, city: 'Pune', blood: 'B-', conditions: ['Hypothyroidism', 'Knee osteoarthritis'],
    meds: ['Levothyroxine 50 mcg'], joinedDaysAgo: 210,
  },
  { name: 'Manoj Das', gender: 'male', age: 47, city: 'Bengaluru', blood: 'A-', allergies: ['Sulfa drugs'], conditions: ['High cholesterol'], joinedDaysAgo: 190 },
  { name: 'Zoya Ansari', gender: 'female', age: 26, city: 'Hyderabad', blood: 'O+', allergies: ['Peanuts'], joinedDaysAgo: 150 },
  { name: 'Kunal Bhatia', gender: 'male', age: 31, city: 'Gurugram', blood: 'B+', joinedDaysAgo: 120 },
  {
    name: 'Meenakshi Sundaram', gender: 'female', age: 68, city: 'Chennai', blood: 'A+', conditions: ['Cataract (left eye)', 'High blood pressure'],
    meds: ['Telmisartan 40 mg'], joinedDaysAgo: 100,
  },
  { name: 'Siddharth Jain', gender: 'male', age: 23, city: 'Mumbai', blood: 'AB-', conditions: ['Acne'], joinedDaysAgo: 75 },
  { name: 'Ritika Chawla', gender: 'female', age: 36, city: 'New Delhi', blood: 'O+', allergies: ['Ibuprofen'], joinedDaysAgo: 45 },
];

export function createPatients(): Patient[] {
  return PATIENTS.map((p, i): Patient => {
    const id = `p${i + 1}`;
    const isDemo = i === 0;
    return {
      id,
      userId: `u-${id}`,
      name: p.name,
      gender: p.gender,
      dob: dobForAge(p.age, ['03-12', '06-15', '09-04', '11-21', '01-30', '07-08'][i % 6]),
      phone: phone(12001 + i),
      email: isDemo ? 'patient@mediease.demo' : emailFor(p.name),
      city: p.city,
      address: p.address,
      bloodGroup: p.blood,
      heightCm: p.heightCm,
      weightKg: p.weightKg,
      allergies: p.allergies ?? [],
      conditions: p.conditions ?? [],
      currentMedications: p.meds ?? [],
      emergencyContact: isDemo
        ? { name: 'Kavya Mehta', relation: 'Spouse', phone: phone(14001) }
        : i % 3 === 0
          ? { name: 'Family contact', relation: 'Sibling', phone: phone(15001 + i) }
          : undefined,
      insurance: isDemo
        ? { provider: 'Evergreen Health Cover (demo)', policyNo: 'DEMO-POL-482913', validTill: `${new Date().getFullYear() + 1}-03-31` }
        : i % 4 === 2
          ? { provider: 'Bluewave Mediclaim (demo)', policyNo: `DEMO-POL-${300100 + i * 77}` }
          : undefined,
      createdAt: at(-p.joinedDaysAgo, '11:20'),
      // A suspended account's patient record starts inactive too, so the two admin views agree.
      status: SUSPENDED.has(`u-${id}`) ? 'inactive' : 'active',
    };
  });
}

// ---- Family members --------------------------------------------------------------

export function createFamily(): FamilyMember[] {
  return [
    {
      id: 'f1', ownerId: 'p1', name: 'Kavya Mehta', relation: 'spouse', gender: 'female', dob: dobForAge(32, '02-18'),
      phone: phone(14001), bloodGroup: 'A+', allergies: [], conditions: [], createdAt: at(-395, '19:10'),
    },
    {
      id: 'f2', ownerId: 'p1', name: 'Aarav Mehta', relation: 'child', gender: 'male', dob: dobForAge(6, '08-09'),
      bloodGroup: 'O+', allergies: ['Egg'], conditions: [], createdAt: at(-395, '19:14'),
    },
    {
      id: 'f3', ownerId: 'p1', name: 'Prakash Mehta', relation: 'parent', gender: 'male', dob: dobForAge(66, '12-01'),
      phone: phone(14003), bloodGroup: 'O+', allergies: [], conditions: ['High blood pressure', 'Type 2 diabetes'], createdAt: at(-200, '10:02'),
    },
    {
      id: 'f4', ownerId: 'p2', name: 'Inaya Khan', relation: 'child', gender: 'female', dob: dobForAge(3, '05-27'),
      allergies: [], conditions: [], createdAt: at(-300, '16:45'),
    },
    {
      id: 'f5', ownerId: 'p10', name: 'Ramesh Sundaram', relation: 'spouse', gender: 'male', dob: dobForAge(72, '10-10'),
      phone: phone(14005), bloodGroup: 'B+', allergies: [], conditions: ['Glaucoma'], createdAt: at(-98, '09:30'),
    },
    {
      id: 'f6', ownerId: 'p9', name: 'Vihaan Bhatia', relation: 'child', gender: 'male', dob: dobForAge(4, '04-14'),
      bloodGroup: 'B+', allergies: [], conditions: [], createdAt: at(-118, '20:05'),
    },
    {
      id: 'f7', ownerId: 'p4', name: 'Anika Sharma', relation: 'child', gender: 'female', dob: dobForAge(12, '09-22'),
      allergies: ['Dust'], conditions: ['Childhood asthma'], createdAt: at(-255, '18:40'),
    },
  ];
}

// ---- Users -------------------------------------------------------------------------

/** IDs of accounts that start suspended, so the admin screens have something to show. */
const SUSPENDED = new Set(['u-p11', 'u-p12']);

export function createUsers(patients: Patient[], doctors: Doctor[]): User[] {
  const admin: User = {
    id: 'u-admin',
    role: 'admin',
    name: 'Neeraj Sethi',
    email: 'admin@mediease.demo',
    phone: phone(11001),
    password: DEMO_PASSWORD,
    status: 'active',
    createdAt: at(-900, '10:00'),
    onboarded: false,
  };

  const patientUsers = patients.map((p, i): User => {
    const isDemo = p.id === 'p1';
    return {
      id: `u-${p.id}`,
      role: 'patient',
      name: p.name,
      email: p.email,
      phone: p.phone,
      password: DEMO_PASSWORD,
      status: SUSPENDED.has(`u-${p.id}`) ? 'suspended' : 'active',
      createdAt: p.createdAt,
      lastLoginAt: isDemo ? undefined : minutesAgo(60 * (6 + i * 17)),
      patientId: p.id,
      onboarded: isDemo ? false : true,
    };
  });

  const doctorUsers = doctors.map((d, i): User => {
    const isDemo = d.id === 'd1';
    return {
      id: `u-${d.id}`,
      role: 'doctor',
      name: d.name,
      email: isDemo ? 'doctor@mediease.demo' : emailFor(d.name),
      phone: phone(13001 + i),
      password: DEMO_PASSWORD,
      status: SUSPENDED.has(`u-${d.id}`) ? 'suspended' : 'active',
      createdAt: at(-Math.max(1, daysSince(d.joinedAt)), '12:00'),
      lastLoginAt: isDemo || d.status === 'pending' ? undefined : minutesAgo(60 * (3 + i * 11)),
      doctorId: d.id,
      onboarded: isDemo ? false : true,
    };
  });

  return [admin, ...patientUsers, ...doctorUsers];
}

function daysSince(isoDate: string): number {
  const [y, m, d] = isoDate.split('-').map(Number);
  const then = new Date(y, m - 1, d, 12);
  const now = new Date();
  now.setHours(12, 0, 0, 0);
  return Math.round((now.getTime() - then.getTime()) / 86_400_000);
}
