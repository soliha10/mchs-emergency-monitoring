/** Demo accounts (client-side mock auth); one demo password for all. */
export type Role = "OPERATOR" | "DUTY" | "PILOT";

export interface Account {
  id: string;
  email: string;
  name: string;
  role: Role;
}

export const DEMO_LOGIN = "admin123";
export const DEMO_PASSWORD = "admin123";

export const ACCOUNTS: Account[] = [
  { id: "u1", email: "operator@emergency.demo", name: "Aziza Rahimova", role: "OPERATOR" },
  { id: "u2", email: "duty@emergency.demo", name: "Rustam Karimov", role: "DUTY" },
  { id: "u3", email: "pilot@emergency.demo", name: "Timur Saidov", role: "PILOT" },
];
