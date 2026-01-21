
export interface Product {
  id: string;
  name: string;
  price: number;
  category: string;
  image: string;
  stock: number;
}

export interface Category {
  id: string;
  name: string;
}

export interface CartItem extends Product {
  quantity: number;
}

export interface Sale {
  id: string;
  items: CartItem[];
  total: number;
  timestamp: number;
  paymentMethod: 'cash' | 'card' | 'pix';
  status?: 'completed' | 'cancelled';
}

export interface CashierSession {
  id?: string;
  isOpen: boolean;
  openedAt?: number;
  initialBalance: number;
  currentBalance: number;
}

export enum View {
  POS = 'pos',
  DASHBOARD = 'dashboard',
  INVENTORY = 'inventory',
  CATEGORIES = 'categories',
  HISTORY = 'history'
}
