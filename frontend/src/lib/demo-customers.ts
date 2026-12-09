export interface DemoCustomer {
  email: string;
  name: string;
  hint: string;
}

export const DEMO_CUSTOMERS: readonly DemoCustomer[] = [
  { email: "oliver.bennett@example.com", name: "Oliver Bennett", hint: "GB · GBP · WELCOME10" },
  { email: "aoife.murphy@example.com", name: "Aoife Murphy", hint: "IE · EUR · HOME15 furniture" },
  { email: "harry.clarke@example.com", name: "Harry Clarke", hint: "GB · EUR – currency differs from country" },
  { email: "siobhan.walsh@example.com", name: "Siobhan Walsh", hint: "IE · GBP – no coupons" },
  { email: "emily.carter@example.com", name: "Emily Carter", hint: "GB · GBP · 6 abandoned orders" },
  { email: "conor.byrne@example.com", name: "Conor Byrne", hint: "IE · EUR · three coupons" },
];
