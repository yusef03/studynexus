export interface User {
  id: string;
  email: string;
  full_name: string | null;
  university: string | null;
  preferred_language: string;
  is_admin: boolean;
  created_at: string;
}
