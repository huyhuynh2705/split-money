export type Expense = {
  id: string;
  date: string; // ISO YYYY-MM-DD
  payer: string;
  amount: number;
  sharedWith: string[];
  note: string;
};

export type AppData = {
  members: string[];
  expenses: Expense[];
  doneWeeks: string[];
};

export type Balance = {
  person: string;
  amount: number; // > 0: should receive, < 0: should pay
};

export type Settlement = {
  from: string;
  to: string;
  amount: number;
};

export type EntryKind = "chi" | "thu" | "chuyen";

export type Entry = {
  id: string;
  date: string; // ISO YYYY-MM-DD
  kind: EntryKind;
  amount: number;
  note: string;
  accountId: string; // "chuyen": the account money leaves
  toAccountId?: string; // "chuyen" only
};

export type Account = {
  id: string;
  name: string;
  hidden?: boolean;
};

// Actual money per account on a date, either before ("start") or after ("end") that day's entries.
export type Checkpoint = {
  id: string;
  date: string;
  at: "start" | "end";
  balances: Record<string, number>;
};

export type PersonalData = {
  entries: Entry[];
  accounts: Account[];
  checkpoints: Checkpoint[];
};
