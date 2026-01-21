
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { HashRouter, Routes, Route, Link, useLocation, useNavigate } from 'react-router-dom';
import { 
  ShoppingBag, 
  LayoutDashboard, 
  Package, 
  History, 
  Unlock, 
  Lock,
  Plus,
  Minus,
  CheckCircle,
  Menu,
  X,
  Sparkles,
  TrendingUp,
  DollarSign,
  ShoppingCart,
  Search,
  Printer,
  ChevronLeft,
  Loader2,
  Trash2,
  Edit,
  Tag,
  AlertTriangle,
  RotateCcw
} from 'lucide-react';
import { 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer, 
  AreaChart, 
  Area,
  PieChart,
  Pie,
  Cell
} from 'recharts';
import { Product, CartItem, Sale, CashierSession, Category } from './types';
import { getBusinessInsights } from './services/geminiService';
import { supabase } from './lib/supabase';

const COLORS = ['#6366f1', '#8b5cf6', '#ec4899', '#f43f5e', '#f97316'];

const App: React.FC = () => {
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [sales, setSales] = useState<Sale[]>([]);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [session, setSession] = useState<CashierSession>({
    isOpen: false,
    initialBalance: 0,
    currentBalance: 0
  });
  const [isLoading, setIsLoading] = useState(true);
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [insights, setInsights] = useState<string>("");
  const [isInsightLoading, setIsInsightLoading] = useState(false);
  const [isOpeningModal, setIsOpeningModal] = useState(false);
  const [lastSale, setLastSale] = useState<Sale | null>(null);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      // Carrega Produtos
      const { data: prodData } = await supabase.from('products').select('*').order('name');
      if (prodData) setProducts(prodData);

      // Carrega Categorias
      const { data: catData } = await supabase.from('categories').select('*').order('name');
      if (catData) setCategories(catData || []);

      // Carrega Sessão Ativa
      const { data: sessData } = await supabase
        .from('sessions')
        .select('*')
        .eq('is_open', true)
        .order('opened_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      
      if (sessData) {
        setSession({
          id: sessData.id,
          isOpen: true,
          openedAt: sessData.opened_at,
          initialBalance: sessData.initial_balance,
          currentBalance: sessData.current_balance
        });
      } else {
        setSession({ isOpen: false, initialBalance: 0, currentBalance: 0 });
      }

      // Carrega Vendas
      const { data: salesData } = await supabase.from('sales').select('*').order('timestamp', { ascending: false });
      if (salesData) {
        setSales(salesData.map(s => ({
          ...s, 
          paymentMethod: s.payment_method, // Mapeia snake_case para camelCase
          items: s.items as CartItem[]
        })));
      }

    } catch (error) {
      console.error("Erro ao carregar dados:", error);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleOpenCashier = async (amount: number) => {
    const newSession = {
      is_open: true,
      opened_at: Date.now(),
      initial_balance: amount,
      current_balance: amount
    };

    const { data, error } = await supabase.from('sessions').insert(newSession).select().single();
    if (error) {
      alert("Erro ao abrir caixa no banco de dados.");
      return;
    }

    if (data) {
      setSession({
        id: data.id,
        isOpen: true,
        openedAt: data.opened_at,
        initialBalance: data.initial_balance,
        currentBalance: data.current_balance
      });
      setIsOpeningModal(false);
    }
  };

  const closeCashier = async () => {
    if (!session.id) return;
    if(window.confirm("Deseja realmente fechar o caixa e encerrar o turno?")) {
      const { error } = await supabase
        .from('sessions')
        .update({ is_open: false, closed_at: Date.now() })
        .eq('id', session.id);

      if (!error) {
        setSession({ isOpen: false, initialBalance: 0, currentBalance: 0 });
        alert("Caixa fechado com sucesso!");
      }
    }
  };

  const addToCart = (product: Product) => {
    if (!session.isOpen) return;
    setCart(prev => {
      const existing = prev.find(item => item.id === product.id);
      if (existing) {
        return prev.map(item => item.id === product.id ? { ...item, quantity: item.quantity + 1 } : item);
      }
      return [...prev, { ...product, quantity: 1 }];
    });
  };

  const updateQuantity = (id: string, delta: number) => {
    setCart(prev => prev.map(item => {
      if (item.id === id) {
        const newQty = Math.max(0, item.quantity + delta);
        return { ...item, quantity: newQty };
      }
      return item;
    }).filter(item => item.quantity > 0));
  };

  const finalizeSale = async (paymentMethod: Sale['paymentMethod']) => {
    const total = cart.reduce((acc, item) => acc + (item.price * item.quantity), 0);
    const saleId = Math.random().toString(36).substr(2, 6).toUpperCase();
    
    // Objeto para o banco (snake_case)
    const saleToDb = {
      id: saleId,
      items: cart,
      total,
      timestamp: Date.now(),
      payment_method: paymentMethod,
      status: 'completed'
    };

    const { error: saleError } = await supabase.from('sales').insert(saleToDb);
    if (saleError) {
      console.error(saleError);
      return alert("Erro ao salvar venda no banco de dados.");
    }

    // Atualiza saldo do caixa no banco
    const newBalance = session.currentBalance + total;
    if (session.id) {
      await supabase.from('sessions').update({ current_balance: newBalance }).eq('id', session.id);
    }

    // Atualiza estoque no banco
    for (const item of cart) {
      const product = products.find(p => p.id === item.id);
      if (product) {
        await supabase.from('products').update({ stock: product.stock - item.quantity }).eq('id', item.id);
      }
    }

    // Objeto para o estado (camelCase)
    const saleForState: Sale = {
      id: saleToDb.id,
      items: saleToDb.items as CartItem[],
      total: saleToDb.total,
      timestamp: saleToDb.timestamp,
      paymentMethod,
      status: 'completed'
    };

    setSales(prev => [saleForState, ...prev]);
    setSession(prev => ({ ...prev, currentBalance: newBalance }));
    setProducts(prev => prev.map(p => {
      const soldItem = cart.find(ci => ci.id === p.id);
      if (soldItem) return { ...p, stock: p.stock - soldItem.quantity };
      return p;
    }));

    setLastSale(saleForState);
    setCart([]);
  };

  const handleCancelSale = async (sale: Sale) => {
    if (sale.status === 'cancelled') return;
    if (!window.confirm(`Deseja cancelar a venda #${sale.id}? O valor será estornado do caixa e os itens voltarão ao estoque.`)) return;

    try {
      const { error } = await supabase.from('sales').update({ status: 'cancelled' }).eq('id', sale.id);
      if (error) throw error;

      // Devolve ao estoque
      for (const item of sale.items) {
        const prod = products.find(p => p.id === item.id);
        if (prod) {
          await supabase.from('products').update({ stock: prod.stock + item.quantity }).eq('id', item.id);
        }
      }

      // Estorna do caixa se ele estiver aberto
      if (session.isOpen && session.id) {
        const newBalance = session.currentBalance - sale.total;
        await supabase.from('sessions').update({ current_balance: newBalance }).eq('id', session.id);
        setSession(prev => ({ ...prev, currentBalance: newBalance }));
      }

      setSales(prev => prev.map(s => s.id === sale.id ? { ...s, status: 'cancelled' } : s));
      setProducts(prev => prev.map(p => {
        const item = sale.items.find(i => i.id === p.id);
        if (item) return { ...p, stock: p.stock + item.quantity };
        return p;
      }));
      
      alert("Venda cancelada e estoque atualizado!");
    } catch (e) {
      alert("Erro ao processar cancelamento.");
    }
  };

  const handleFetchInsights = async () => {
    setIsInsightLoading(true);
    const text = await getBusinessInsights(sales);
    setInsights(text || "");
    setIsInsightLoading(false);
  };

  if (isLoading) {
    return (
      <div className="h-screen w-full flex flex-col items-center justify-center bg-slate-50">
        <Loader2 size={48} className="text-indigo-600 animate-spin mb-4" />
        <p className="text-slate-500 font-medium">Carregando dados do Nexus POS...</p>
      </div>
    );
  }

  return (
    <HashRouter>
      <div className="flex h-screen overflow-hidden bg-slate-50">
        <Sidebar isSidebarOpen={isSidebarOpen} setIsSidebarOpen={setIsSidebarOpen} session={session} onOpenRequest={() => setIsOpeningModal(true)} onCloseRequest={closeCashier} />
        
        <main className="flex-1 h-screen overflow-hidden flex flex-col relative">
          <Routes>
            <Route path="/" element={
              <POSView 
                products={products} 
                cart={cart} 
                session={session} 
                onAddToCart={addToCart} 
                onUpdateQty={updateQuantity} 
                onFinalize={finalizeSale} 
                onOpenCashier={() => setIsOpeningModal(true)}
              />
            } />
            <Route path="/dashboard" element={
              <AdminLayout title="Dashboard">
                <DashboardView 
                  sales={sales} 
                  insights={insights} 
                  isLoadingInsights={isInsightLoading} 
                  onRefreshInsights={handleFetchInsights}
                />
              </AdminLayout>
            } />
            <Route path="/inventory" element={
              <AdminLayout title="Produtos">
                <InventoryView products={products} categories={categories} onRefresh={loadData} />
              </AdminLayout>
            } />
            <Route path="/categories" element={
              <AdminLayout title="Categorias">
                <CategoriesView categories={categories} onRefresh={loadData} />
              </AdminLayout>
            } />
            <Route path="/history" element={
              <AdminLayout title="Vendas">
                <HistoryView sales={sales} onCancel={handleCancelSale} />
              </AdminLayout>
            } />
          </Routes>
        </main>

        {isOpeningModal && <OpeningCashierModal onConfirm={handleOpenCashier} onClose={() => setIsOpeningModal(false)} />}
        {lastSale && <SaleSuccessModal sale={lastSale} onClose={() => setLastSale(null)} />}
      </div>
    </HashRouter>
  );
};

// --- COMPONENTES AUXILIARES ---

const Sidebar = ({ isSidebarOpen, setIsSidebarOpen, session, onOpenRequest, onCloseRequest }: any) => {
  const location = useLocation();
  const isPOS = location.pathname === '/';

  return (
    <aside className={`${isSidebarOpen ? 'w-64' : 'w-20'} ${isPOS ? 'hidden lg:flex' : 'flex'} transition-all duration-300 bg-white border-r border-slate-200 flex-col z-20 shrink-0 h-screen`}>
      <div className="p-6 flex items-center gap-3">
        <div className="bg-indigo-600 p-2 rounded-xl text-white">
          <Sparkles size={24} />
        </div>
        {isSidebarOpen && <span className="font-bold text-xl text-slate-800 tracking-tight">Nexus POS</span>}
      </div>

      <nav className="flex-1 px-4 py-6 space-y-2 overflow-y-auto custom-scrollbar">
        <SidebarLink to="/" icon={<ShoppingBag size={20} />} label="Vendas (PDV)" isOpen={isSidebarOpen} />
        <SidebarLink to="/dashboard" icon={<LayoutDashboard size={20} />} label="Dashboard" isOpen={isSidebarOpen} />
        <SidebarLink to="/inventory" icon={<Package size={20} />} label="Produtos" isOpen={isSidebarOpen} />
        <SidebarLink to="/categories" icon={<Tag size={20} />} label="Categorias" isOpen={isSidebarOpen} />
        <SidebarLink to="/history" icon={<History size={20} />} label="Vendas" isOpen={isSidebarOpen} />
      </nav>

      <div className="p-4 border-t border-slate-100">
        <div className="mb-4 px-2">
           <div className={`p-3 rounded-xl ${session.isOpen ? 'bg-emerald-50 text-emerald-600' : 'bg-slate-100 text-slate-400'}`}>
             <p className="text-[10px] font-black uppercase tracking-widest">{session.isOpen ? 'Caixa Aberto' : 'Caixa Fechado'}</p>
             {session.isOpen && isSidebarOpen && <p className="font-black text-sm">R$ {session.currentBalance.toFixed(2)}</p>}
           </div>
        </div>
        {session.isOpen ? (
          <button onClick={onCloseRequest} className="w-full flex items-center justify-center gap-2 py-3 bg-red-50 text-red-600 rounded-xl hover:bg-red-100 transition-colors">
            <Lock size={18} />
            {isSidebarOpen && <span className="font-medium">Fechar Caixa</span>}
          </button>
        ) : (
          <button onClick={onOpenRequest} className="w-full flex items-center justify-center gap-2 py-3 bg-emerald-50 text-emerald-600 rounded-xl hover:bg-emerald-100 transition-colors">
            <Unlock size={18} />
            {isSidebarOpen && <span className="font-medium">Abrir Caixa</span>}
          </button>
        )}
      </div>
    </aside>
  );
};

const AdminLayout = ({ children, title }: React.PropsWithChildren<{ title: string }>) => (
  <div className="flex flex-col h-full overflow-hidden">
    <header className="sticky top-0 z-10 bg-white/80 backdrop-blur-md border-b border-slate-200 px-8 py-4 flex justify-between items-center shrink-0">
      <h1 className="text-xl font-bold text-slate-800">{title}</h1>
      <div className="h-10 w-10 rounded-full bg-slate-200 flex items-center justify-center text-slate-600 font-bold">AD</div>
    </header>
    <div className="p-4 lg:p-8 flex-1 overflow-y-auto custom-scrollbar">{children}</div>
  </div>
);

const CategoriesView = ({ categories, onRefresh }: { categories: Category[], onRefresh: () => void }) => {
  const [newCat, setNewCat] = useState("");
  const [isAdding, setIsAdding] = useState(false);

  const handleAdd = async () => {
    if (!newCat) return;
    setIsAdding(true);
    await supabase.from('categories').insert({ name: newCat });
    setNewCat("");
    onRefresh();
    setIsAdding(false);
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm("Deseja deletar esta categoria?")) return;
    await supabase.from('categories').delete().eq('id', id);
    onRefresh();
  };

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div className="bg-white p-6 rounded-[2rem] border border-slate-100 shadow-sm flex gap-4">
        <input type="text" placeholder="Nome da nova categoria..." value={newCat} onChange={e => setNewCat(e.target.value)} className="flex-1 px-6 py-4 bg-slate-50 border border-slate-100 rounded-2xl focus:ring-2 focus:ring-indigo-500 outline-none" />
        <button onClick={handleAdd} disabled={isAdding} className="px-8 py-4 bg-indigo-600 text-white font-bold rounded-2xl hover:bg-indigo-700 transition-all disabled:opacity-50">
          {isAdding ? "Adicionando..." : "Adicionar"}
        </button>
      </div>
      <div className="bg-white rounded-[2rem] border border-slate-100 shadow-sm overflow-hidden">
        <table className="w-full text-left">
          <thead className="bg-slate-50 border-b border-slate-100">
            <tr><th className="px-8 py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest">Nome da Categoria</th><th className="px-8 py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest text-right">Ações</th></tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {categories.map(cat => (
              <tr key={cat.id} className="hover:bg-slate-50/50">
                <td className="px-8 py-4 font-bold text-slate-700">{cat.name}</td>
                <td className="px-8 py-4 text-right"><button onClick={() => handleDelete(cat.id)} className="p-2 text-red-400 hover:bg-red-50 rounded-lg transition-colors"><Trash2 size={18} /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

const InventoryView = ({ products, categories, onRefresh }: { products: Product[], categories: Category[], onRefresh: () => void }) => {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingProd, setEditingProd] = useState<Partial<Product> | null>(null);
  const [formData, setFormData] = useState({ name: '', price: '', category: '', stock: '', image: '' });

  const handleOpenEdit = (p?: Product) => {
    if (p) {
      setEditingProd(p);
      setFormData({ name: p.name, price: p.price.toString(), category: p.category, stock: p.stock.toString(), image: p.image });
    } else {
      setEditingProd(null);
      setFormData({ name: '', price: '', category: categories[0]?.name || '', stock: '', image: '' });
    }
    setIsModalOpen(true);
  };

  const handleSave = async () => {
    const payload = {
      name: formData.name,
      price: parseFloat(formData.price),
      category: formData.category,
      stock: parseInt(formData.stock),
      image: formData.image || 'https://images.unsplash.com/photo-1510591509098-f4fdc6d0ff04?auto=format&fit=crop&w=150&q=80'
    };

    if (editingProd?.id) {
      await supabase.from('products').update(payload).eq('id', editingProd.id);
    } else {
      await supabase.from('products').insert(payload);
    }
    setIsModalOpen(false);
    onRefresh();
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm("Excluir este produto?")) return;
    await supabase.from('products').delete().eq('id', id);
    onRefresh();
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <p className="text-slate-500 font-medium">Total de {products.length} produtos cadastrados.</p>
        <button onClick={() => handleOpenEdit()} className="flex items-center gap-2 px-6 py-3 bg-indigo-600 text-white font-bold rounded-2xl hover:bg-indigo-700 shadow-lg shadow-indigo-100 transition-all"><Plus size={20} /> Novo Produto</button>
      </div>
      <div className="bg-white rounded-[2rem] border border-slate-100 shadow-sm overflow-hidden overflow-x-auto">
        <table className="w-full text-left min-w-[800px]">
          <thead className="bg-slate-50 border-b border-slate-100">
            <tr>
              <th className="px-8 py-6 text-[10px] font-black text-slate-400 uppercase tracking-widest">Produto</th>
              <th className="px-8 py-6 text-[10px] font-black text-slate-400 uppercase tracking-widest">Categoria</th>
              <th className="px-8 py-6 text-[10px] font-black text-slate-400 uppercase tracking-widest">Estoque</th>
              <th className="px-8 py-6 text-[10px] font-black text-slate-400 uppercase tracking-widest text-right">Preço</th>
              <th className="px-8 py-6 text-[10px] font-black text-slate-400 uppercase tracking-widest text-right">Ações</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {products.map(p => (
              <tr key={p.id} className="hover:bg-slate-50/50">
                <td className="px-8 py-6"><div className="flex items-center gap-4"><img src={p.image} className="w-12 h-12 rounded-2xl object-cover border border-slate-100" /><span className="font-black text-slate-800">{p.name}</span></div></td>
                <td className="px-8 py-6"><span className="text-[10px] font-black px-3 py-1.5 bg-slate-100 text-slate-500 rounded-lg uppercase">{p.category}</span></td>
                <td className="px-8 py-6"><span className={`px-4 py-1.5 rounded-full text-[10px] font-black uppercase tracking-widest ${p.stock < 10 ? 'bg-red-50 text-red-600' : 'bg-emerald-50 text-emerald-600'}`}>{p.stock} UNID.</span></td>
                <td className="px-8 py-6 text-right font-black text-indigo-600 text-lg">R$ {p.price.toFixed(2)}</td>
                <td className="px-8 py-6 text-right space-x-2">
                  <button onClick={() => handleOpenEdit(p)} className="p-2.5 text-slate-400 hover:bg-slate-100 rounded-xl transition-all"><Edit size={18} /></button>
                  <button onClick={() => handleDelete(p.id)} className="p-2.5 text-red-300 hover:bg-red-50 rounded-xl transition-all"><Trash2 size={18} /></button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {isModalOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="bg-white w-full max-w-lg rounded-[2.5rem] p-8 shadow-2xl animate-in zoom-in-95">
            <h2 className="text-2xl font-black text-slate-800 mb-6">{editingProd ? 'Editar Produto' : 'Novo Produto'}</h2>
            <div className="space-y-4">
              <input placeholder="Nome do produto" value={formData.name} onChange={e => setFormData({...formData, name: e.target.value})} className="w-full p-4 bg-slate-50 border border-slate-100 rounded-2xl" />
              <div className="grid grid-cols-2 gap-4">
                <input placeholder="Preço (R$)" type="number" value={formData.price} onChange={e => setFormData({...formData, price: e.target.value})} className="w-full p-4 bg-slate-50 border border-slate-100 rounded-2xl" />
                <input placeholder="Estoque Inicial" type="number" value={formData.stock} onChange={e => setFormData({...formData, stock: e.target.value})} className="w-full p-4 bg-slate-50 border border-slate-100 rounded-2xl" />
              </div>
              <select value={formData.category} onChange={e => setFormData({...formData, category: e.target.value})} className="w-full p-4 bg-slate-50 border border-slate-100 rounded-2xl">
                {categories.map(c => <option key={c.id} value={c.name}>{c.name}</option>)}
              </select>
              <input placeholder="URL da Imagem (opcional)" value={formData.image} onChange={e => setFormData({...formData, image: e.target.value})} className="w-full p-4 bg-slate-50 border border-slate-100 rounded-2xl" />
              <div className="flex gap-4 pt-4">
                <button onClick={() => setIsModalOpen(false)} className="flex-1 py-4 bg-slate-100 text-slate-600 font-bold rounded-2xl">Cancelar</button>
                <button onClick={handleSave} className="flex-1 py-4 bg-indigo-600 text-white font-bold rounded-2xl shadow-xl shadow-indigo-100">Salvar Produto</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const HistoryView = ({ sales, onCancel }: { sales: Sale[], onCancel: (s: Sale) => void }) => {
  const [selectedSale, setSelectedSale] = useState<Sale | null>(null);
  return (
    <div className="space-y-6 pb-10">
      {sales.length === 0 ? (
        <div className="bg-white p-24 rounded-[3rem] border border-slate-100 flex flex-col items-center text-slate-300">
          <History size={64} className="opacity-10 mb-4" /><p>Nenhuma venda registrada.</p>
        </div>
      ) : (
        sales.map(sale => (
          <div key={sale.id} className={`bg-white p-8 rounded-[2rem] border transition-all flex items-center justify-between group ${sale.status === 'cancelled' ? 'border-red-100 opacity-60' : 'border-slate-100 hover:border-indigo-200'}`}>
            <div className="flex items-center gap-6">
              <div className={`w-16 h-16 rounded-2xl flex items-center justify-center font-black transition-colors ${sale.status === 'cancelled' ? 'bg-red-50 text-red-400' : 'bg-slate-50 text-slate-400 group-hover:bg-indigo-50 group-hover:text-indigo-600'}`}>#{sale.id}</div>
              <div>
                <p className={`text-2xl font-black mb-1 ${sale.status === 'cancelled' ? 'text-red-400 line-through' : 'text-slate-800'}`}>R$ {sale.total.toFixed(2)}</p>
                <div className="flex items-center gap-2 text-xs font-bold text-slate-400 uppercase tracking-widest">
                  <span>{new Date(sale.timestamp).toLocaleString()}</span><span className="w-1.5 h-1.5 rounded-full bg-slate-200"></span><span className="text-indigo-500">{sale.paymentMethod || 'OUTRO'}</span>
                  {sale.status === 'cancelled' && (<><span className="w-1.5 h-1.5 rounded-full bg-slate-200"></span><span className="text-red-500 font-black">CANCELADA</span></>)}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button onClick={() => setSelectedSale(sale)} className="p-4 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-2xl transition-all" title="Ver Detalhes / Reimprimir"><Printer size={24} /></button>
              {sale.status !== 'cancelled' && (<button onClick={() => onCancel(sale)} className="p-4 text-slate-300 hover:text-red-500 hover:bg-red-50 rounded-2xl transition-all" title="Cancelar Venda"><RotateCcw size={24} /></button>)}
            </div>
          </div>
        ))
      )}
      {selectedSale && <SaleSuccessModal sale={selectedSale} onClose={() => setSelectedSale(null)} />}
    </div>
  );
};

const POSView: React.FC<{ 
  products: Product[], 
  cart: CartItem[], 
  session: CashierSession, 
  onAddToCart: (p: Product) => void,
  onUpdateQty: (id: string, delta: number) => void,
  onFinalize: (m: Sale['paymentMethod']) => void,
  onOpenCashier: () => void
}> = ({ products, cart, session, onAddToCart, onUpdateQty, onFinalize, onOpenCashier }) => {
  const [searchQuery, setSearchQuery] = useState("");
  const [showCartMobile, setShowCartMobile] = useState(false);
  const navigate = useNavigate();

  const filteredProducts = useMemo(() => {
    return products.filter(p => p.name.toLowerCase().includes(searchQuery.toLowerCase()) || p.category.toLowerCase().includes(searchQuery.toLowerCase()));
  }, [products, searchQuery]);

  const total = useMemo(() => cart.reduce((acc, item) => acc + (item.price * item.quantity), 0), [cart]);

  if (!session.isOpen) {
    return (
      <div className="h-full w-full flex flex-col items-center justify-center text-center p-6 bg-white overflow-hidden">
        <div className="bg-slate-100 p-10 rounded-full mb-6"><Lock size={80} className="text-slate-300" /></div>
        <h2 className="text-3xl font-bold text-slate-800 mb-2">PDV Bloqueado</h2>
        <p className="text-slate-500 mb-8 max-w-sm text-lg">Para realizar vendas, primeiro abra o caixa.</p>
        <div className="flex flex-col sm:flex-row gap-4 w-full max-w-md">
          <button onClick={onOpenCashier} className="flex-1 py-4 bg-indigo-600 text-white font-bold rounded-2xl hover:bg-indigo-700 shadow-xl shadow-indigo-100 flex items-center justify-center gap-3 transition-all"><Unlock size={24} /> Abrir Caixa</button>
          <button onClick={() => navigate('/dashboard')} className="flex-1 py-4 bg-slate-50 text-slate-600 font-bold rounded-2xl border border-slate-200 hover:bg-slate-100 flex items-center justify-center gap-3 transition-all"><LayoutDashboard size={24} /> Painel Admin</button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col lg:flex-row h-screen overflow-hidden bg-slate-50">
      <div className={`flex-1 flex flex-col min-w-0 ${showCartMobile ? 'hidden lg:flex' : 'flex'} overflow-hidden`}>
        <header className="p-4 lg:p-6 bg-white border-b border-slate-100 flex flex-col gap-4 shrink-0">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <button onClick={() => navigate('/dashboard')} className="flex items-center gap-2 px-3 py-2 text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 rounded-xl transition-all font-medium text-sm group"><ChevronLeft size={20} className="group-hover:-translate-x-1 transition-transform" /> Painel Admin</button>
              <h2 className="text-xl font-bold text-slate-800 border-l border-slate-200 pl-4 hidden sm:block">Frente de Caixa</h2>
            </div>
            <div className="lg:hidden relative">
              <button onClick={() => setShowCartMobile(true)} className="p-3 bg-indigo-600 text-white rounded-xl relative shadow-lg shadow-indigo-200">
                <ShoppingCart size={20} />{cart.length > 0 && <span className="absolute -top-1 -right-1 bg-red-500 text-white text-[10px] w-5 h-5 rounded-full flex items-center justify-center border-2 border-white">{cart.length}</span>}
              </button>
            </div>
          </div>
          <div className="relative"><Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" size={20} /><input type="text" placeholder="Buscar por nome ou categoria..." value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} className="w-full pl-12 pr-4 py-3.5 bg-slate-50 border border-slate-100 rounded-2xl focus:ring-2 focus:ring-indigo-500 outline-none text-slate-700 placeholder:text-slate-400 transition-all shadow-sm" /></div>
        </header>
        <div className="flex-1 overflow-y-auto p-4 lg:p-6 custom-scrollbar pb-24 lg:pb-8">
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-4 lg:gap-6">
            {filteredProducts.map(product => (
              <button key={product.id} onClick={() => onAddToCart(product)} disabled={product.stock <= 0} className={`bg-white p-3 rounded-2xl border border-slate-100 hover:border-indigo-500 hover:shadow-xl transition-all text-left flex flex-col group active:scale-95 ${product.stock <= 0 ? 'opacity-60 cursor-not-allowed grayscale' : ''}`}>
                <div className="relative aspect-square mb-3 overflow-hidden rounded-xl bg-slate-50 border border-slate-100">
                  <img src={product.image} className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-700" loading="lazy" />
                  <div className={`absolute top-2 right-2 bg-white/95 backdrop-blur px-2.5 py-1 rounded-lg text-[10px] font-black shadow-sm border border-slate-100 ${product.stock < 5 ? 'text-red-600' : 'text-slate-800'}`}>{product.stock} DISP.</div>
                </div>
                <h3 className="font-bold text-slate-800 text-sm line-clamp-2 mb-1 min-h-[40px] leading-tight">{product.name}</h3><p className="text-[10px] font-bold text-slate-400 uppercase tracking-wide mb-3">{product.category}</p>
                <div className="mt-auto flex justify-between items-center"><div className="font-black text-indigo-600 text-lg">R$ {product.price.toFixed(2)}</div><div className="w-8 h-8 rounded-lg bg-slate-50 flex items-center justify-center text-slate-400 group-hover:bg-indigo-600 group-hover:text-white transition-colors"><Plus size={16} /></div></div>
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className={`w-full lg:w-[400px] bg-white border-l border-slate-200 flex flex-col ${showCartMobile ? 'flex fixed inset-0 z-50 animate-in slide-in-from-bottom duration-300' : 'hidden lg:flex'} overflow-hidden shadow-2xl lg:shadow-none`}>
        <header className="p-6 border-b border-slate-100 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3"><div className="p-2.5 bg-indigo-50 text-indigo-600 rounded-xl"><ShoppingCart size={22} /></div><h2 className="font-black text-slate-800 text-lg">Meu Pedido</h2></div>
          <button onClick={() => setShowCartMobile(false)} className="lg:hidden p-2.5 text-slate-400 hover:bg-slate-50 rounded-xl transition-colors"><X size={24} /></button>
        </header>
        <div className="flex-1 overflow-y-auto p-6 space-y-4 custom-scrollbar">
          {cart.length === 0 ? (<div className="h-full flex flex-col items-center justify-center text-slate-300"><ShoppingBag size={54} className="mb-4 opacity-10" /><p className="font-medium">Seu carrinho está vazio</p></div>) : (
            cart.map(item => (
              <div key={item.id} className="flex items-center gap-4 bg-slate-50 p-4 rounded-2xl border border-slate-100 animate-in fade-in slide-in-from-right-2">
                <div className="flex-1 min-w-0"><h4 className="font-bold text-slate-800 text-sm truncate">{item.name}</h4><p className="text-indigo-600 font-black text-xs">R$ {(item.price * item.quantity).toFixed(2)}</p></div>
                <div className="flex items-center gap-3 bg-white rounded-xl p-1.5 shadow-sm border border-slate-200">
                  {/* Fixed: Use onUpdateQty from props instead of non-existent updateQuantity */}
                  <button onClick={() => onUpdateQty(item.id, -1)} className="w-8 h-8 flex items-center justify-center hover:bg-red-50 hover:text-red-500 rounded-lg transition-colors"><Minus size={14} /></button>
                  <span className="w-6 text-center text-sm font-black">{item.quantity}</span>
                  {/* Fixed: Use onUpdateQty from props instead of non-existent updateQuantity */}
                  <button onClick={() => onUpdateQty(item.id, 1)} className="w-8 h-8 flex items-center justify-center hover:bg-indigo-50 hover:text-indigo-500 rounded-lg transition-colors"><Plus size={14} /></button>
                </div>
              </div>
            ))
          )}
        </div>
        <div className="p-8 bg-slate-50 border-t border-slate-200 space-y-6 shrink-0 shadow-[0_-10px_20px_-10px_rgba(0,0,0,0.05)]">
          <div className="flex justify-between items-center text-slate-800 font-black text-2xl"><span>Total</span><span className="text-indigo-600">R$ {total.toFixed(2)}</span></div>
          <div className="grid grid-cols-3 gap-3 pb-safe">
            {/* Fixed: Use onFinalize from props instead of non-existent finalizeSale */}
            <PaymentButton icon="💸" label="Dinheiro" onClick={() => onFinalize('cash')} disabled={cart.length === 0} />
            <PaymentButton icon="💳" label="Cartão" onClick={() => onFinalize('card')} disabled={cart.length === 0} />
            <PaymentButton icon="📱" label="Pix" onClick={() => onFinalize('pix')} disabled={cart.length === 0} />
          </div>
        </div>
      </div>
    </div>
  );
};

const OpeningCashierModal = ({ onConfirm, onClose }: { onConfirm: (val: number) => void, onClose: () => void }) => {
  const [value, setValue] = useState("");
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in">
      <div className="bg-white w-full max-w-md rounded-[2.5rem] p-8 shadow-2xl animate-in zoom-in-95">
        <div className="flex justify-between items-center mb-6">
          <div className="flex items-center gap-3"><div className="p-3.5 bg-emerald-100 text-emerald-600 rounded-2xl"><Unlock size={24} /></div><h2 className="text-2xl font-black text-slate-800">Abrir Caixa</h2></div>
          <button onClick={onClose} className="p-2.5 hover:bg-slate-100 rounded-xl text-slate-400"><X size={20} /></button>
        </div>
        <p className="text-slate-500 mb-8 font-medium">Insira o valor inicial para o fundo de caixa do turno atual.</p>
        <div className="space-y-6">
          <div className="relative"><span className="absolute left-6 top-1/2 -translate-y-1/2 text-2xl font-black text-slate-300">R$</span><input autoFocus type="number" placeholder="0,00" value={value} onChange={(e) => setValue(e.target.value)} className="w-full text-4xl font-black pl-16 pr-6 py-8 bg-slate-50 border border-slate-100 rounded-3xl focus:ring-4 focus:ring-emerald-500/10 focus:border-emerald-500 outline-none placeholder:text-slate-200 transition-all" /></div>
          <button disabled={!value || parseFloat(value) < 0} onClick={() => onConfirm(parseFloat(value))} className="w-full py-5 bg-emerald-500 text-white font-black rounded-3xl hover:bg-emerald-600 transition-all shadow-xl shadow-emerald-100 disabled:opacity-50 text-lg">Confirmar e Abrir</button>
        </div>
      </div>
    </div>
  );
};

const SaleSuccessModal = ({ sale, onClose }: { sale: Sale, onClose: () => void }) => {
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-indigo-900/40 backdrop-blur-sm animate-in fade-in">
      <div className="bg-white w-full max-w-md rounded-[3rem] overflow-hidden shadow-2xl animate-in slide-in-from-bottom-8">
        <div className="p-10 flex flex-col items-center text-center">
          <div className={`w-24 h-24 rounded-full flex items-center justify-center mb-8 animate-bounce ${sale.status === 'cancelled' ? 'bg-red-100 text-red-500' : 'bg-emerald-100 text-emerald-500'}`}>{sale.status === 'cancelled' ? <AlertTriangle size={48} strokeWidth={3} /> : <CheckCircle size={48} strokeWidth={3} />}</div>
          <h2 className="text-3xl font-black text-slate-800 mb-2">{sale.status === 'cancelled' ? 'Venda Cancelada' : 'Sucesso!'}</h2>
          <p className="text-slate-400 font-bold mb-10 tracking-tight uppercase text-xs">Transação #{sale.id} • {sale.paymentMethod}</p>
          <div className="w-full bg-slate-50 rounded-[2rem] p-8 mb-10 text-left space-y-4 border border-slate-100">
             <div className="max-h-40 overflow-y-auto custom-scrollbar pr-2 space-y-2">
               {sale.items.map(item => (
                 <div key={item.id} className="flex justify-between text-sm font-medium"><span className="text-slate-500">{item.quantity}x {item.name}</span><span className="font-bold text-slate-800">R$ {(item.price * item.quantity).toFixed(2)}</span></div>
               ))}
             </div>
             <div className="pt-6 border-t border-slate-200 flex justify-between items-center"><span className="font-bold text-slate-400 uppercase tracking-widest text-xs">Total</span><span className="text-3xl font-black text-indigo-600">R$ {sale.total.toFixed(2)}</span></div>
          </div>
          <div className="grid grid-cols-1 w-full gap-4">
            {sale.status !== 'cancelled' && (<button onClick={() => window.print()} className="w-full py-5 bg-indigo-600 text-white font-black rounded-3xl hover:bg-indigo-700 flex items-center justify-center gap-3 shadow-xl"><Printer size={22} /> Imprimir Cupom</button>)}
            <button onClick={onClose} className="w-full py-5 bg-slate-100 text-slate-600 font-black rounded-3xl hover:bg-slate-200">Fechar</button>
          </div>
        </div>
        <div id="print-receipt" className="hidden font-mono text-[10px] w-full max-w-[80mm] mx-auto bg-white text-black p-4">
           <div className="text-center mb-4 uppercase font-bold"><h1 className="text-lg">NEXUS POS</h1>{sale.status === 'cancelled' && <h2 className="text-sm bg-black text-white px-2 py-1">VENDA CANCELADA</h2>}<p>Data: {new Date(sale.timestamp).toLocaleString()}</p><p>Pedido: #{sale.id}</p></div>
           <div className="border-b border-dashed border-black mb-2"></div>
           <table className="w-full mb-2 uppercase"><tbody>{sale.items.map(i => (<tr key={i.id}><td className="py-1">{i.name.substring(0, 18)}</td><td className="text-center">{i.quantity}</td><td className="text-right">{(i.price * i.quantity).toFixed(2)}</td></tr>))}</tbody></table>
           <div className="border-b border-dashed border-black my-2"></div>
           <div className="flex justify-between font-bold text-sm uppercase"><span>Total</span><span>R$ {sale.total.toFixed(2)}</span></div>
           <p className="mt-4 text-center text-[8px] uppercase">Obrigado pela preferência!</p>
        </div>
      </div>
    </div>
  );
};

const SidebarLink: React.FC<{ to: string, icon: React.ReactNode, label: string, isOpen: boolean }> = ({ to, icon, label, isOpen }) => {
  const location = useLocation();
  const isActive = location.pathname === (to === '/' ? '' : to) || (location.pathname === '/' && to === '/');
  return (<Link to={to} className={`flex items-center gap-3 px-4 py-3.5 rounded-2xl transition-all ${isActive ? 'bg-indigo-600 text-white shadow-xl shadow-indigo-100' : 'text-slate-400 hover:bg-slate-50 hover:text-indigo-600'}`}>{isActive ? icon : icon}{isOpen && <span className="font-bold text-sm">{label}</span>}</Link>);
};

const PaymentButton: React.FC<{ icon: string, label: string, onClick: () => void, disabled?: boolean }> = ({ icon, label, onClick, disabled }) => (
  <button onClick={onClick} disabled={disabled} className={`flex flex-col items-center justify-center p-4 rounded-3xl border transition-all ${disabled ? 'opacity-30 cursor-not-allowed bg-slate-100 grayscale' : 'bg-white border-slate-200 hover:border-indigo-500 hover:bg-indigo-50 active:scale-95 shadow-sm'}`}><span className="text-3xl mb-1.5">{icon}</span><span className="text-[10px] font-black uppercase tracking-widest text-slate-500">{label}</span></button>
);

const DashboardView: React.FC<{ sales: any[], insights: string, isLoadingInsights: boolean, onRefreshInsights: () => void }> = ({ sales, insights, isLoadingInsights, onRefreshInsights }) => {
  const activeSales = useMemo(() => sales.filter(s => s.status !== 'cancelled'), [sales]);
  const dailyData = useMemo(() => {
    const map: Record<string, number> = {};
    activeSales.slice(0, 14).forEach(s => {
      const day = new Date(s.timestamp).toLocaleDateString();
      map[day] = (map[day] || 0) + s.total;
    });
    return Object.entries(map).map(([name, total]) => ({ name, total }));
  }, [activeSales]);
  const categoryData = useMemo(() => {
    const map: Record<string, number> = {};
    activeSales.forEach(s => {
      const items = Array.isArray(s.items) ? s.items : [];
      items.forEach((i: any) => { map[i.category] = (map[i.category] || 0) + i.quantity; });
    });
    return Object.entries(map).map(([name, value]) => ({ name, value }));
  }, [activeSales]);
  const stats = [
    { label: 'Vendas Ativas', value: activeSales.length, icon: <TrendingUp size={20} />, color: 'bg-indigo-100 text-indigo-600' },
    { label: 'Faturamento', value: `R$ ${activeSales.reduce((a, b) => a + b.total, 0).toFixed(2)}`, icon: <DollarSign size={20} />, color: 'bg-emerald-100 text-emerald-600' },
    { label: 'Ticket Médio', value: `R$ ${(activeSales.reduce((a, b) => a + b.total, 0) / (activeSales.length || 1)).toFixed(2)}`, icon: <CheckCircle size={20} />, color: 'bg-amber-100 text-amber-600' },
  ];
  return (
    <div className="space-y-8 pb-10">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">{stats.map((stat, idx) => (<div key={idx} className="bg-white p-8 rounded-[2rem] border border-slate-100 shadow-sm flex items-center gap-6"><div className={`p-5 rounded-2xl ${stat.color}`}>{stat.icon}</div><div><p className="text-xs text-slate-400 font-bold uppercase mb-1">{stat.label}</p><p className="text-3xl font-black text-slate-800">{stat.value}</p></div></div>))}</div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        <div className="bg-white p-8 rounded-[2.5rem] border border-slate-100 min-h-[400px]"><h3 className="text-lg font-black mb-8 uppercase tracking-tight">Evolução Diária</h3><div className="h-64"><ResponsiveContainer width="100%" height="100%"><AreaChart data={dailyData}><defs><linearGradient id="colorTotal" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="#6366f1" stopOpacity={0.15}/><stop offset="95%" stopColor="#6366f1" stopOpacity={0}/></linearGradient></defs><CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" /><XAxis dataKey="name" axisLine={false} tickLine={false} tick={{fill: '#94a3b8', fontSize: 10, fontWeight: 700}} /><YAxis axisLine={false} tickLine={false} tick={{fill: '#94a3b8', fontSize: 10, fontWeight: 700}} /><Tooltip /><Area type="monotone" dataKey="total" stroke="#6366f1" strokeWidth={4} fillOpacity={1} fill="url(#colorTotal)" /></AreaChart></ResponsiveContainer></div></div>
        <div className="bg-white p-8 rounded-[2.5rem] border border-slate-100 flex flex-col items-center"><h3 className="text-lg font-black mb-8 uppercase tracking-tight self-start">Mix de Categorias</h3><div className="h-64 w-full"><ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={categoryData} cx="50%" cy="50%" innerRadius={70} outerRadius={90} paddingAngle={8} dataKey="value" stroke="none" cornerRadius={10}>{categoryData.map((e, i) => (<Cell key={i} fill={COLORS[i % COLORS.length]} />))}</Pie><Tooltip /></PieChart></ResponsiveContainer></div></div>
      </div>
      <div className="bg-gradient-to-br from-indigo-600 to-violet-700 p-10 rounded-[3rem] text-white shadow-2xl">
        <div className="flex justify-between items-start mb-8"><div className="flex items-center gap-4"><div className="p-3 bg-white/20 rounded-2xl"><Sparkles size={28} className="text-indigo-100" /></div><div><h3 className="text-2xl font-black">Nexus AI Insights</h3><p className="text-indigo-100 opacity-80">Estratégias baseadas em dados reais</p></div></div><button onClick={onRefreshInsights} disabled={isLoadingInsights} className="px-6 py-3 bg-white/10 hover:bg-white/20 rounded-2xl text-xs font-black uppercase tracking-widest transition-all backdrop-blur-sm border border-white/10">{isLoadingInsights ? "Analisando..." : "Atualizar"}</button></div>
        <div className="bg-black/10 rounded-3xl p-8 border border-white/5 backdrop-blur-md"><p className="leading-relaxed font-medium text-lg italic opacity-95">"{insights || "O caixa precisa de mais vendas para gerar análises preditivas."}"</p></div>
      </div>
    </div>
  );
};

export default App;
