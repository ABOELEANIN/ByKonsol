// The page as it comes with the app. What the Super Admin publishes takes its place (public.site_content, key 'landing').
import { CONTACT } from '@/infra/http/site'
import type { LandingContent } from './content'
import { preview } from './preview'

export const DEFAULT_CONTENT: LandingContent = {
  v: 1,
  previewRevision: 6,
  nav: {
    cta: {
      href: `mailto:${CONTACT}?subject=MyLogistics%20demo%20request`,
      label: 'Request Demo',
    },
    login: {
      href: '/login',
      label: 'Log In',
    },
  },
  hero: {
    sub: 'Track every shipment, assign tasks to your team and coordinate with carriers and customs brokers in one workspace.',
    title1: 'Free',
    title2: 'for logistics directors and managers.',
    eyebrow: 'Results-as-a-Service · OMS/LMS · Supply chain',
    primary: {
      href: '/login',
      label: 'Get started free',
    },
    secondary: {
      label: 'Try the demo',
      href: '#studio',
    },
  },
  theme: {
    a1: '#129AF1',
    a2: '#4754E8',
    a3: '#8844F5',
    bg: '#04111A',
  },
  footer: {
    note: 'ByKONSOL · 2026',
  },
  contact: {
    email: CONTACT,
  },
  sections: [
    {
      id: 'modules',
      show: true,
      type: 'modules',
      items: [
        {
          id: 'm1',
          code: 'FOU · FOREIGN OUTBOUND',
          desc: 'Manage and track all outbound shipments to international destinations — from customs clearance to last-mile delivery confirmation.',
          name: 'Foreign Outbound',
          color: '#129AF1',
          features: [
            'Export documentation & customs filing',
            'LSP integration & booking',
            'Real-time shipment tracking',
            'Duty drawback management',
          ],
          example: {
            label: 'Export',
            scene: 'A container leaves Alexandria for Rotterdam.',
            steps: [
              {
                name: 'Booking',
                text: 'Confirm space with the carrier and record the vessel and sailing date.',
              },
              {
                name: 'Documents',
                text: 'Match the packing list and commercial invoice to the export order.',
              },
              {
                name: 'Departure',
                text: 'Record the loaded container and monitor the vessel’s departure.',
              },
              {
                name: 'Delivery',
                text: 'Confirm delivery and keep the shipment documents together.',
              },
            ],
          },
        },
        {
          id: 'm2',
          code: 'FIN · FOREIGN INBOUND',
          desc: 'Coordinate all incoming international shipments — purchase orders, supplier management, port clearance, and inland delivery to your FC.',
          name: 'Foreign Inbound',
          color: '#8844F5',
          features: [
            'PO & supplier portal',
            'Import customs clearance',
            'Demurrage & detention alerts',
            'Goods receipt & GRN',
          ],
          example: {
            label: 'Import',
            scene: 'A purchase order travels from Shanghai to your warehouse.',
            steps: [
              {
                name: 'Purchase order',
                text: 'Link supplier quantities and expected dates to the inbound shipment.',
              },
              {
                name: 'Transit',
                text: 'Check the vessel’s estimated arrival and coordinate with your broker.',
              },
              {
                name: 'Clearance',
                text: 'Review the declaration status and record release before arranging pickup.',
              },
              {
                name: 'Receipt',
                text: 'Match received quantities to the purchase order and record any shortages.',
              },
            ],
          },
        },
        {
          id: 'm3',
          code: 'LOU · LOCAL OUTBOUND',
          desc: 'Streamline mainland order fulfilment — from warehouse pick-and-pack to local carrier handoff and proof of delivery.',
          name: 'Local Outbound',
          color: '#22C55E',
          features: [
            'Order management & prioritisation',
            'Local LSP dispatch',
            'Returns & RMA handling',
            'POD capture & KPIs',
          ],
          example: {
            label: 'Local delivery',
            scene: 'A Cairo order moves from the fulfilment centre to a customer in Giza.',
            steps: [
              {
                name: 'Prioritise',
                text: 'Group orders by delivery area and promised dispatch time.',
              },
              {
                name: 'Dispatch',
                text: 'Assign a local carrier and record the handover.',
              },
              {
                name: 'Delivery',
                text: 'Track the delivery attempt and capture proof of delivery.',
              },
              {
                name: 'Returns',
                text: 'If delivery fails, trace the return to the fulfilment centre.',
              },
            ],
          },
        },
        {
          id: 'm4',
          code: 'LIN · LOCAL INBOUND',
          desc: 'Control local supplier inflows — mainland procurement, local transport coordination, and seamless warehouse receiving.',
          name: 'Local Inbound',
          color: '#F97316',
          features: [
            'Local supplier management',
            'Delivery scheduling',
            'Quality inspection gates',
            'Inventory posting & WMS sync',
          ],
          example: {
            label: 'Local receipt',
            scene: 'A local supplier delivers parts to your factory.',
            steps: [
              {
                name: 'Schedule',
                text: 'Reserve a receiving slot for the supplier’s delivery.',
              },
              {
                name: 'Receive',
                text: 'Count the cartons and compare them with the delivery note.',
              },
              {
                name: 'Inspect',
                text: 'Record damaged items and separate them for review.',
              },
              {
                name: 'Post stock',
                text: 'Post accepted quantities and reconcile the warehouse records.',
              },
            ],
          },
        },
      ],
      label: 'Core Modules',
      title: 'Explore a shipment workflow',
      navLabel: 'Shipping',
    },
    {
      id: 'cdz',
      sub: preview.sub,
      show: true,
      type: 'zones',
      items: preview.items,
      label: preview.label,
      title: preview.title,
      navLabel: 'Customs',
    },
    {
      id: 'platform',
      show: true,
      type: 'features',
      items: [
        {
          id: 'f1',
          icon: 'layers',
          text: 'Pre-built connectors for all approved Logistics Service Providers. Rate cards, booking, tracking, and invoice reconciliation — automated.',
          color: '#129AF1',
          title: 'LSP Integration Hub',
        },
        {
          id: 'f2',
          icon: 'grid',
          text: 'One source of truth across Purchasing, Sales, Planning, and Logistics. Shipment IDs, cost codes, and statuses align across every department.',
          color: '#8844F5',
          title: 'Unified Data Model',
        },
        {
          id: 'f3',
          icon: 'pulse',
          text: 'Real-time visibility across all active shipments, exception alerts, cost-to-budget variance, and KPI tracking — module by module.',
          color: '#22C55E',
          title: 'Live Operations Dashboard',
        },
        {
          id: 'f4',
          icon: 'clock',
          text: preview.platform,
          color: '#129AF1',
          title: 'Customs Compliance Engine',
        },
        {
          id: 'f5',
          icon: 'users',
          text: 'Granular RBAC across all modules. Purchasing, Sales, Logistics, and Finance each see exactly what they need — nothing more.',
          color: '#8844F5',
          title: 'Role-Based Access',
        },
        {
          id: 'f6',
          icon: 'database',
          text: 'Centralised database of external organizations — LSPs, suppliers, customers, ports, and customs authorities. One place to govern, one place to trust.',
          color: '#22C55E',
          title: 'Master Data Registry',
        },
      ],
      label: 'Platform',
      title: 'Tools for your logistics team',
      navLabel: 'Platform',
    },
    {
      id: 'cta',
      sub: 'If you ship your own goods, the shipment modules of MyLogistics (foreign and local, inbound and outbound) are always free. You pay only for compliance, such as customs filing. Prefer a guided tour? Choose what you’d like to see and request a demo.',
      show: true,
      type: 'cta',
      title: 'Get started free',
      primary: {
        href: `mailto:${CONTACT}?subject=MyLogistics%20demo%20request`,
        label: 'Request a Demo',
      },
      navLabel: '',
      secondary: {
        href: '/login',
        label: 'Get started free',
      },
    },
  ],
  tab: {
    title: 'MyLogistics',
    icon: '',
  },
  extras: {
    studio: {
      intro:
        'Try a shipment from Shanghai to Alexandria. Set the steps, assign the work and see what each external organization receives.',
      local:
        'Sample workspace · Changes stay on this page until you reload. Outside responses and connections are simulated.',
      label: 'Interactive demo',
      title: 'Build your logistics workspace',
    },
    cost: {
      label: 'Landed cost example',
      title: 'What does each unit cost?',
      intro:
        'Adjust the shipment totals in USD to see the cost per unit. This example spreads the costs evenly across identical units. Enter duty as an amount.',
    },
    pricing: {
      label: 'Pricing',
      title: 'Logistics is always free. You pay only for compliance.',
      raas: 'MyLogistics is RaaS: Results-as-a-Service',
      intro:
        'Besides the monthly price, your fees follow the results you get: filings made, duty recovered, export support collected.',
      free: {
        name: 'Logistics',
        price: 'Always free',
        text: 'For organizations that ship their own goods. All four shipment modules, with no time limit.',
        note: 'Logistics providers pay a fee for each shipment.',
      },
      paid: {
        name: 'Compliance',
        price: '$100',
        per: 'a month',
        text: 'For your organization, when you use the compliance modules.',
        more: 'Plus a fee for what you use:',
        fees: [
          { amount: '$1', text: 'for each customs filing' },
          { amount: '1%', text: 'of the import duty you recover' },
          { amount: '0.5%', text: 'of the export support you collect' },
          { amount: '0.25%', text: 'of the invoice value of your QIZ exports' },
          { amount: '0.10%', text: 'of the landed cost you manage' },
        ],
        note: 'Prices are in US dollars.',
      },
    },
    faq: {
      title: 'Access and demos',
      items: [
        {
          q: 'Who can use MyLogistics for free?',
          a: 'If you ship your own goods, the shipment modules of MyLogistics (foreign and local, inbound and outbound) are always free. You pay only for compliance, such as customs filing. Logistics providers pay for the shipment modules.',
        },
        {
          q: 'Can we focus on one shipping flow?',
          a: 'Yes. Include the flow, route and handover you want to review in your demo request.',
        },
        {
          q: 'What should I prepare?',
          a: 'Bring a sample shipment with sensitive details removed. Identify where your team loses time, from booking through clearance and receipt.',
        },
        {
          q: 'What about access for other roles?',
          a: 'Select “Access for other roles” below and include the roles you need in your demo request.',
        },
      ],
    },
    topics: [
      'Full platform',
      'Workflow builder and custom tables',
      'Task assignment and external portals',
      'External integrations',
      'Imports and exports',
      'Local shipments',
      'Customs programs',
      preview.topic,
      'Landed cost',
      'Access for other roles',
    ],
  },
}
