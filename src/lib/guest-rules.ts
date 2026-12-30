// The page guests open with the QR code on the table (/qr). Shared by the server and the browser.

export type GuestInfo = {
  wifiName: string;
  /** Empty = open network. */ wifiPassword: string;
  /** Google link that opens the review form. Empty = the restaurant's place on Google Maps. */ reviewUrl: string;
};

export type Feedback = { id: number; rating: number; comment: string | null; table_name: string | null; created_at: Date };
