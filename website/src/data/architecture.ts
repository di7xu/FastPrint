import type { ArchitectureLayer } from '../types';

export const ARCHITECTURE_LAYERS: ArchitectureLayer[] = [
  {
    id: 'layer-ui',
    order: 5,
    title: 'Customer QR & Counter Desk',
    subtitle: 'Mobile Browser Intake + Windows Counter Screen',
    highlightTag: 'Separate Customer Access',
    summary:
      'Students scan your desk QR on their phone without installing any app, while shop owners control active orders, pricing, and shop status on the desktop screen.',
    capabilities: [
      'One permanent counter QR that carries your rates and online payment options',
      'Instant UPI, Card & Netbanking checkout plus Pay at Counter support',
      'Live order queue cards: Waiting, Printing Now, and Paid Status',
      'One-tap Open / Closed switch for your shop',
    ],
    guarantees: [
      'Customers scanning your QR can never open shop owner settings',
      'Automatic sequential tokens (#A-101, #A-102) prevent crowd confusion',
      'Clean, easy-to-read buttons with zero confusing setup steps',
    ],
    accentHex: '#0D6E6E',
  },
  {
    id: 'layer-worker',
    order: 4,
    title: 'Password PDF Unlock & Page Trimmer',
    subtitle: 'Smart Pre-Upload Document Preparation',
    highlightTag: 'Faster Customer Checkout',
    summary:
      'Customers unlock password-protected bank files, admit cards, or study notes right on their own phone and remove blank or unwanted pages before sending.',
    capabilities: [
      'Unlock protected PDF files before they reach your counter',
      'Delete unnecessary pages or choose exact page ranges',
      'Rotate sideways pages right before printing',
      'Supports both PDF and Word (.docx) documents smoothly',
    ],
    guarantees: [
      'Document passwords stay strictly on the customer’s phone',
      'Large 80+ page notes prepare cleanly without freezing',
      'Shopkeepers receive clean, ready-to-print documents',
    ],
    accentHex: '#1D4ED8',
  },
  {
    id: 'layer-rust',
    order: 3,
    title: 'Fast Order & Price Counter',
    subtitle: 'Instant Page Counting & Bill Calculation',
    highlightTag: 'Fast Counter Performance',
    summary:
      'Verifies actual document page counts automatically and calculates accurate print + binding totals based on your shop rate card—even on everyday 4 GB shop computers.',
    capabilities: [
      'Automatic page count detection on every received document',
      'Custom rates for B&W, Color, Single/Double-Sided, and Spiral Binding',
      'Handles up to 100 MB large project PDFs smoothly over Wi-Fi',
      'Built-in background update checker for newer versions',
    ],
    guarantees: [
      'Billing matches your real shop rate card accurately',
      'Runs lightly in the background without slowing down your shop PC',
      'Reliable queue tracking even during peak exam rush',
    ],
    accentHex: '#C26A18',
  },
  {
    id: 'layer-db',
    order: 2,
    title: 'Auto-Clean Storage & Cloud Sync',
    subtitle: 'Tidy Shop Computer & Flexible Setup',
    highlightTag: 'Automatic Disk Cleanup',
    summary:
      'Works smoothly right on your shop counter computer during daily work and keeps your hard drive clean by automatically clearing customer files once pickup is marked ready.',
    capabilities: [
      'Clean first-time shop setup wizard in under 2 minutes',
      'Keeps daily token order numbers running smoothly',
      'Auto-deletes finished customer documents after Ready for Pickup',
      'Optional online backup support when needed',
    ],
    guarantees: [
      'Starts fresh with only your real shop details and real orders',
      'Prevents old customer PDFs from filling up your shop storage',
      'Protects customer privacy at every busy counter',
    ],
    accentHex: '#4338CA',
  },
  {
    id: 'layer-windows',
    order: 1,
    title: 'Windows App & Direct Printer Control',
    subtitle: 'Installed Windows Program + Silent Print Spooler',
    highlightTag: '16 MB Complete Setup',
    summary:
      'Installs like an authentic Windows program inside Settings > Apps, connects directly to USB or shared printers, and handles upgrades or uninstalls cleanly without stuck files.',
    capabilities: [
      'Lists all connected Canon, HP, Epson, and Brother Windows printers',
      'Remembers your favorite default counter printer automatically',
      'Direct Single/Double-Sided, B&W/Color, Copies, and Page Range control',
      'Safe one-click uninstall and seamless version upgrades',
    ],
    guarantees: [
      'Stops repetitive print-dialog clicks for every customer order',
      'Closes active windows automatically before updating or uninstalling',
      'Clean 16 MB Windows setup package with no heavy extras',
    ],
    accentHex: '#0F766E',
  },
];
