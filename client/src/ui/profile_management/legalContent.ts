export interface LegalSection {
  heading: string;
  body: string;
}

export interface LegalDocument {
  title: string;
  effectiveLabel: string;
  sections: LegalSection[];
}

export const TERMS_OF_SERVICE_DOC: LegalDocument = {
  title: 'Terms of Service',
  effectiveLabel: 'Aligned with Malaysia PDPA 2010 (Amendment 2024) · Version 2026-12-03',
  sections: [
    {
      heading: '1. Scope & Governing Law',
      body: 'MindSpark Digital Learning Platform is governed by the laws of Malaysia, including the Personal Data Protection Act 2010 as amended by the Personal Data Protection (Amendment) Act 2024 (PDPA 2024). By creating or using an account, you agree to these Terms of Service and our Privacy Policy.',
    },
    {
      heading: '2. Authorized Educator & Administrator Use',
      body: 'MindSpark is intended solely for authorized educators and administrators supporting learners. New educator accounts require explicit consent to these terms, administrator approval, and assigned student permissions before accessing learner records.',
    },
    {
      heading: '3. Learner Access & Authorization',
      body: 'Learners do not create personal email or password accounts and use profiles managed by their assigned educator or administrator. Educators and administrators are responsible for ensuring that appropriate institutional, parental, or guardian authorization is in place before recording learner information.',
    },
    {
      heading: '4. Account Security & Data Protection Duties',
      body: 'You must keep your sign-in credentials confidential, sign out on shared devices, and access only the learner profiles assigned to you. You must not export, share, or repurpose personal data outside authorized educational support, and must immediately report any suspected unauthorized access or personal data breach to your administrator or Data Protection Officer.',
    },
    {
      heading: '5. Suspension & Termination',
      body: 'Accounts that remain inactive, are rejected during review, or violate these Terms of Service or PDPA 2024 safeguards may be suspended or deactivated by an administrator.',
    },
  ],
};

export const PRIVACY_POLICY_DOC: LegalDocument = {
  title: 'Privacy Policy',
  effectiveLabel: 'Notice under Malaysia PDPA 2010 (Amendment 2024) · Version 2026-12-03',
  sections: [
    {
      heading: '1. Data Controller & Data Protection Officer (DPO)',
      body: 'MindSpark acts as the Data Controller for personal data processed on this platform. Questions, consent withdrawals, or PDPA 2024 rights requests may be directed to our Data Protection Officer (DPO) at privacy@mindspark.my or through your institution administrator.',
    },
    {
      heading: '2. Personal Data & Sensitive Data Collected',
      body: 'For educators and administrators, we collect your full name, email address, internal account identifier, hashed password or Google/Apple sign-in identifier, approval status, and legal consent timestamps/versions. For learners, we store only display profiles, assigned educator links, learning preferences, and progress records without learner emails or passwords. MindSpark does not collect biometric data; any learning-support preferences are treated as confidential and processed only with explicit authorization.',
    },
    {
      heading: '3. Purpose, Choice & Legal Basis',
      body: 'Personal data is processed solely for authentication, role-based access control, administrator approval, educational activity delivery, and security auditing. Providing educator account data is voluntary, though required to create and maintain an account.',
    },
    {
      heading: '4. Data Processors & Cross-Border Transfers',
      body: 'Personal data is accessible only to authorized administrators, assigned educators, and essential technical service providers (Data Processors) bound by statutory and contractual PDPA 2024 security obligations, such as Google or Apple when you choose social sign-in. Any cross-border transfer outside Malaysia occurs only where equivalent data protection or approved contractual safeguards are in place.',
    },
    {
      heading: '5. Security, Retention & Breach Notification',
      body: 'We protect personal data using password hashing, token verification, role-based access controls, and audit logs of sign-ins, profile updates, and permission changes, retaining data only as long as needed for educational delivery or legal compliance. In the event of a personal data breach, we will notify the Personal Data Protection Commissioner (JPDP) as soon as practicable and notify affected individuals where significant harm is likely.',
    },
    {
      heading: '6. Your Rights under PDPA 2024',
      body: 'You have the right to request access to or correction of your personal data, withdraw consent or limit processing, and request data portability (a structured, machine-readable copy or transfer of your personal data to another data controller, subject to technical feasibility and identity verification) by contacting the DPO.',
    },
  ],
};

export function getLegalDocument(doc: 'terms' | 'privacy'): LegalDocument {
  return doc === 'terms' ? TERMS_OF_SERVICE_DOC : PRIVACY_POLICY_DOC;
}
