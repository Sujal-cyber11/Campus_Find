// PLACEHOLDER: replaced with real data in the listings step; delete this file then.

export interface SampleItem {
  id: string;
  type: "lost" | "found";
  title: string;
  category: string;
  location: string;
  dateLabel: string;
  imageUrl: string | null;
  href: string;
}

export const SAMPLE_FOUND_ITEMS: ReadonlyArray<SampleItem> = [
  {
    id: "sample-found-1",
    type: "found",
    title: "Black Steel Water Bottle",
    category: "Accessories",
    location: "Central Library",
    dateLabel: "8 Dec 2026",
    imageUrl: null,
    href: "/reports/sample-found-1",
  },
  {
    id: "sample-found-2",
    type: "found",
    title: "Scientific Calculator (fx-991ES)",
    category: "Electronics",
    location: "Block 2 (CSE)",
    dateLabel: "8 Dec 2026",
    imageUrl: null,
    href: "/reports/sample-found-2",
  },
  {
    id: "sample-found-3",
    type: "found",
    title: "Spiral Engineering Mathematics Notebook",
    category: "Books & Notes",
    location: "Canteen",
    dateLabel: "7 Dec 2026",
    imageUrl: null,
    href: "/reports/sample-found-3",
  },
];

export const SAMPLE_LOST_ITEMS: ReadonlyArray<SampleItem> = [
  {
    id: "sample-lost-1",
    type: "lost",
    title: "Silver Keyring with Two Keys",
    category: "Keys",
    location: "Parking Area",
    dateLabel: "9 Dec 2026",
    imageUrl: null,
    href: "/reports/sample-lost-1",
  },
  {
    id: "sample-lost-2",
    type: "lost",
    title: "Wired Earphones in Small Grey Pouch",
    category: "Electronics",
    location: "Computer Labs",
    dateLabel: "8 Dec 2026",
    imageUrl: null,
    href: "/reports/sample-lost-2",
  },
  {
    id: "sample-lost-3",
    type: "lost",
    title: "Navy Blue Zippered Hoodie (Medium)",
    category: "Clothing",
    location: "Sports Ground",
    dateLabel: "7 Dec 2026",
    imageUrl: null,
    href: "/reports/sample-lost-3",
  },
];
