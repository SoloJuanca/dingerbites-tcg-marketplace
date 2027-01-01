'use client';

import { useState, useEffect, useMemo } from 'react';
import toast from 'react-hot-toast';
import { useAuth } from '../../../lib/AuthContext';
import AdminLayout from '../../../components/admin/AdminLayout/AdminLayout';
import OrdersToolbar from './OrdersToolbar';
import OrdersTableView from './OrdersTableView';
import { ORDER_STATUSES, getStatusColor, getStatusLabel } from '../../../lib/orderStatus';
import styles from './orders.module.css';

export default function AdminOrders() {
  const { apiRequest, isAuthenticated } = useAuth();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [sortBy, setSortBy] = useState('newest');

  const [filters, setFilters] = useState({
    status: '',
    search: '',
    dateFrom: '',
    dateTo: '',
  });
  const [pagination, setPagination] = useState({
    page: 1,
    limit: 20,
    total: 0,
    totalPages: 0,
  });

  useEffect(() => {
    if (isAuthenticated) {
      loadOrders();
    }
  }, [filters, pagination.page, isAuthenticated]);

  const loadOrders = async () => {
    try {
      setLoading(true);
      const params = new URLSearchParams({
        page: pagination.page,
        limit: pagination.limit,
      });

      if (filters.status) params.append('status', filters.status);
      if (filters.search) params.append('search', filters.search);
      if (filters.dateFrom) params.append('dateFrom', filters.dateFrom);
      if (filters.dateTo) params.append('dateTo', filters.dateTo);

      const response = await apiRequest(`/api/admin/orders?${params.toString()}`);

      if (response.ok) {
        const data = await response.json();
        setOrders(data.orders);
        setPagination((prev) => ({
          ...prev,
          total: data.pagination.total,
          totalPages: data.pagination.totalPages,
        }));
      } else {
        toast.error('Error al cargar los pedidos');
      }
    } catch (error) {
      console.error('Error loading orders:', error);
      toast.error('Error al conectar con el servidor');
    } finally {
      setLoading(false);
    }
  };

  const handleFilterChange = (key, value) => {
    setFilters((prev) => ({ ...prev, [key]: value }));
    setPagination((prev) => ({ ...prev, page: 1 }));
  };

  const handlePageChange = (newPage) => {
    setPagination((prev) => ({ ...prev, page: newPage }));
  };

  const formatCurrency = (amount) => {
    return new Intl.NumberFormat('es-MX', {
      style: 'currency',
      currency: 'MXN',
    }).format(amount);
  };

  const formatDate = (dateString) => {
    return new Date(dateString).toLocaleDateString('es-MX', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const sortedOrders = useMemo(() => {
    const sorted = [...orders];
    switch (sortBy) {
      case 'oldest':
        sorted.sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
        break;
      case 'highest':
        sorted.sort((a, b) => (b.total_amount || 0) - (a.total_amount || 0));
        break;
      case 'lowest':
        sorted.sort((a, b) => (a.total_amount || 0) - (b.total_amount || 0));
        break;
      default:
        sorted.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    }
    return sorted;
  }, [orders, sortBy]);

  return (
    <AdminLayout title="Pedidos">
      <div className={styles.container}>
        <OrdersToolbar
          filters={filters}
          onFilterChange={handleFilterChange}
          sortBy={sortBy}
          onSortChange={setSortBy}
          statuses={ORDER_STATUSES}
          orders={orders}
        />

        <OrdersTableView
          orders={sortedOrders}
          loading={loading}
          pagination={pagination}
          onPageChange={handlePageChange}
          getStatusColor={getStatusColor}
          getStatusLabel={getStatusLabel}
          formatCurrency={formatCurrency}
          formatDate={formatDate}
        />
      </div>
    </AdminLayout>
  );
}
