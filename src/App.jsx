import { useState, useEffect } from 'react'
import { createClient } from '@supabase/supabase-js'

// Fixed client with proper bigint handling + better config
const supabase = createClient(
  'https://porkppatrgzazvnwiuym.supabase.co',
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBvcmtwcGF0cmd6YXp2bndpdXltIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjQ4NDcxNzcsImV4cCI6MjA4MDQyMzE3N30.VB8Q3ooAKbwjbaFMY3J0b7rxL058j4kqBED2a74MIk4',
  {
    db: { schema: 'public' },
    realtime: { params: { eventsPerSecond: 10 } }
  }
)

export default function App() {
  const [orders, setOrders] = useState([])
  const [cart, setCart] = useState([])
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [msg, setMsg] = useState('')
  const [myPhone, setMyPhone] = useState(() => {
    return localStorage.getItem('myPhone') || ''
  })
  const [notifiedOrderIds, setNotifiedOrderIds] = useState(() => {
    const saved = localStorage.getItem('notifiedOrderIds')
    return saved ? JSON.parse(saved) : []
  })
  const [hasLoadedInitially, setHasLoadedInitially] = useState(false)
  const [readyNotification, setReadyNotification] = useState(null)
  const isKitchen = location.pathname === '/kitchen'

 

  useEffect(() => {
    // Initial load
    supabase
      .from('orders')
      .select('*')
      .order('created_at', { ascending: true })
      .then(({ data }) => {
        setOrders(data || [])
        
        // Check for ready orders ONLY on FIRST page load (not when myPhone changes)
        if (!isKitchen && myPhone && data && !hasLoadedInitially) {
          setHasLoadedInitially(true)
          
          const readyOrders = data.filter(
            o => o.phone === myPhone && 
                 o.status === 'ready' && 
                 !notifiedOrderIds.includes(o.id)
          )
          
          if (readyOrders.length > 0) {
            readyOrders.forEach(order => {
              new Audio('https://assets.mixkit.co/sfx/preview/mixkit-classic-short-service-bell-2982.mp3').play()
              if (navigator.vibrate) navigator.vibrate([500, 300, 500])
              
              // Show custom notification
              setReadyNotification({
                name: order.name,
                total: order.total,
                items: order.items
              })
              
              // Mark as notified
              const newNotified = [...notifiedOrderIds, order.id]
              setNotifiedOrderIds(newNotified)
              localStorage.setItem('notifiedOrderIds', JSON.stringify(newNotified))
            })
          }
        }
      })

    // Real-time listener (INSERT + UPDATE)
    const channel = supabase
      .channel('orders-channel')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'orders' }, (payload) => {
        setOrders((prev) => [...prev, payload.new])
        if (isKitchen) {
          new Audio('https://assets.mixkit.co/sfx/preview/mixkit-bell-notification-933.mp3').play()
        }
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'orders' }, (payload) => {
        setOrders((prev) =>
          prev.map((o) => (o.id === payload.new.id ? payload.new : o))
        )
        // Real-time notification when status changes to ready
        if (!isKitchen && 
            payload.new.status === 'ready' && 
            payload.new.phone === myPhone &&
            !notifiedOrderIds.includes(payload.new.id)) {
          new Audio('https://assets.mixkit.co/sfx/preview/mixkit-classic-short-service-bell-2982.mp3').play()
          if (navigator.vibrate) navigator.vibrate([500, 300, 500])
          
          // Show custom notification
          setReadyNotification({
            name: payload.new.name,
            total: payload.new.total,
            items: payload.new.items
          })
          
          const newNotified = [...notifiedOrderIds, payload.new.id]
          setNotifiedOrderIds(newNotified)
          localStorage.setItem('notifiedOrderIds', JSON.stringify(newNotified))
        }
      })
      .subscribe()

    return () => supabase.removeChannel(channel)
  }, [isKitchen, myPhone])

  const menu = [
    { id: 1, name: 'Chicken Inasal', price: 120 },
    { id: 2, name: 'Pork Sisig', price: 110 },
    { id: 3, name: 'Beef Caldereta', price: 130 },
    { id: 4, name: 'Bangus Meal', price: 95 },
    { id: 5, name: 'Halo-Halo', price: 85 },
    { id: 6, name: 'Iced Coffee', price: 45 },
  ]

  const addToCart = (item) =>
    setCart((prev) => [...prev, { ...item, cartId: Date.now() + Math.random() }])

  const removeFromCart = (cartId) =>
    setCart((prev) => prev.filter((i) => i.cartId !== cartId))

  const placeOrder = async () => {
    if (!name.trim() || !phone.trim() || cart.length === 0) {
      setMsg('Fill name, phone, and add items')
      return
    }

    const { error } = await supabase.from('orders').insert({
      name: name.trim(),
      phone: phone.trim(),
      items: cart.map((i) => ({ name: i.name, price: i.price })),
      total: cart.reduce((s, i) => s + i.price, 0),
      status: 'pending',
    })

    if (error) {
      console.error('Place order error:', error)
      setMsg('Error — try again')
    } else {
      const phoneNum = phone.trim()
      setMyPhone(phoneNum)
      localStorage.setItem('myPhone', phoneNum)
      setCart([])
      setName('')
      setPhone('')
      setMsg('✅ Order placed! You\'ll be notified when ready.')
      setTimeout(() => setMsg(''), 6000)
    }
  }

  const markReady = async (id) => {
    console.log('Marking order as ready:', id)

    const { error } = await supabase
      .from('orders')
      .update({ status: 'ready' })
      .eq('id', id)

    if (error) {
      console.error('Failed to update order:', error)
      alert('Error: Could not mark as ready. Check console.')
    } else {
      console.log('Order marked as ready! Customer will be notified.')
    }
  }

  const clearMyPhone = () => {
    setMyPhone('')
    setNotifiedOrderIds([])
    localStorage.removeItem('myPhone')
    localStorage.removeItem('notifiedOrderIds')
    setMsg('Phone number cleared. You can place a new order.')
    setTimeout(() => setMsg(''), 3000)
  }

  // KITCHEN VIEW - Mobile Friendly
  if (isKitchen) {
    const pending = orders.filter((o) => o.status === 'pending')
    return (
      <div style={{ minHeight: '100vh', background: '#0f172a', color: '#e2e8f0', padding: '1rem', fontFamily: 'system-ui' }}>
        <h1 style={{ textAlign: 'center', fontSize: 'clamp(1.8rem, 5vw, 2.8rem)', fontWeight: '700', margin: '1rem 0 2rem' }}>
          KITCHEN DISPLAY
        </h1>
        {pending.length === 0 ? (
          <p style={{ textAlign: 'center', fontSize: 'clamp(1.2rem, 4vw, 2rem)', opacity: 0.6 }}>No pending orders</p>
        ) : (
          <div style={{ maxWidth: '1000px', margin: '0 auto', display: 'grid', gap: '1rem' }}>
            {pending.map((order) => (
              <div key={order.id} style={{ background: '#1e293b', borderRadius: '0.75rem', padding: '1.25rem', boxShadow: '0 10px 30px rgba(0,0,0,0.4)' }}>
                <h2 style={{ margin: '0 0 0.75rem', fontSize: 'clamp(1.2rem, 4vw, 1.9rem)', wordBreak: 'break-word' }}>
                  {order.name} • {order.phone}
                </h2>
                {order.items.map((it, i) => (
                  <div key={i} style={{ display: 'flex', justifyContent: 'space-between', padding: '0.4rem 0', fontSize: 'clamp(0.9rem, 3vw, 1rem)' }}>
                    <span>• {it.name}</span>
                    <span>₱{it.price}</span>
                  </div>
                ))}
                <div style={{ fontSize: 'clamp(1.4rem, 5vw, 2.2rem)', fontWeight: '700', textAlign: 'right', margin: '1.5rem 0 1rem' }}>
                  TOTAL: ₱{order.total}
                </div>
                <button
                  onClick={() => markReady(order.id)}
                  style={{ 
                    width: '100%', 
                    background: '#22c55e', 
                    color: 'white', 
                    padding: 'clamp(1rem, 3vw, 1.4rem)', 
                    borderRadius: '0.75rem', 
                    fontSize: 'clamp(1.2rem, 4vw, 1.7rem)', 
                    fontWeight: '700', 
                    border: 'none', 
                    cursor: 'pointer',
                    touchAction: 'manipulation'
                  }}
                >
                  ORDER READY!
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    )
  }

  // STUDENT VIEW - Mobile Friendly
  const myOrders = orders.filter((o) => o.phone === myPhone)

  return (
    <div style={{ minHeight: '100vh', background: '#f8fafc', color: '#0f172a', padding: '1rem', fontFamily: 'system-ui', position: 'relative' }}>
      {/* Custom Ready Notification Modal */}
      {readyNotification && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          background: 'rgba(0, 0, 0, 0.7)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 9999,
          padding: '1rem',
          animation: 'fadeIn 0.3s ease'
        }}>
          <div style={{
            background: 'white',
            borderRadius: '1.5rem',
            padding: '2rem',
            maxWidth: '400px',
            width: '100%',
            boxShadow: '0 20px 60px rgba(0, 0, 0, 0.3)',
            animation: 'slideUp 0.4s ease',
            textAlign: 'center'
          }}>
            <div style={{
              width: '80px',
              height: '80px',
              background: 'linear-gradient(135deg, #22c55e 0%, #16a34a 100%)',
              borderRadius: '50%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              margin: '0 auto 1.5rem',
              fontSize: '3rem',
              animation: 'bounce 0.6s ease',
              color: 'white',
              fontWeight: '800'
            }}>
              ✓
            </div>
            
            <h2 style={{
              fontSize: 'clamp(1.5rem, 5vw, 2rem)',
              fontWeight: '800',
              color: '#0f172a',
              margin: '0 0 0.5rem',
              letterSpacing: '-0.02em'
            }}>
              ORDER READY!
            </h2>
            
            <p style={{
              fontSize: 'clamp(1rem, 3vw, 1.1rem)',
              color: '#64748b',
              margin: '0 0 1.5rem'
            }}>
              Your delicious food is ready for pickup
            </p>
            
            <div style={{
              background: '#f8fafc',
              borderRadius: '1rem',
              padding: '1.25rem',
              marginBottom: '1.5rem',
              textAlign: 'left'
            }}>
              <div style={{
                fontSize: 'clamp(0.9rem, 2.5vw, 1rem)',
                color: '#64748b',
                marginBottom: '0.5rem'
              }}>
                Order for:
              </div>
              <div style={{
                fontSize: 'clamp(1.1rem, 4vw, 1.3rem)',
                fontWeight: '700',
                color: '#0f172a',
                marginBottom: '1rem'
              }}>
                {readyNotification.name}
              </div>
              
              <div style={{
                borderTop: '1px solid #e2e8f0',
                paddingTop: '0.75rem',
                marginBottom: '0.75rem'
              }}>
                {readyNotification.items.map((item, i) => (
                  <div key={i} style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    fontSize: 'clamp(0.85rem, 2.5vw, 0.95rem)',
                    color: '#475569',
                    marginBottom: '0.4rem'
                  }}>
                    <span>• {item.name}</span>
                    <span>₱{item.price}</span>
                  </div>
                ))}
              </div>
              
              <div style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                paddingTop: '0.75rem',
                borderTop: '2px solid #e2e8f0'
              }}>
                <span style={{
                  fontSize: 'clamp(1rem, 3vw, 1.1rem)',
                  fontWeight: '700',
                  color: '#0f172a'
                }}>
                  Total
                </span>
                <span style={{
                  fontSize: 'clamp(1.3rem, 4vw, 1.5rem)',
                  fontWeight: '800',
                  color: '#22c55e'
                }}>
                  ₱{readyNotification.total}
                </span>
              </div>
            </div>
            
            <button
              onClick={() => setReadyNotification(null)}
              style={{
                width: '100%',
                background: 'linear-gradient(135deg, #22c55e 0%, #16a34a 100%)',
                color: 'white',
                border: 'none',
                padding: '1rem 2rem',
                borderRadius: '0.75rem',
                fontSize: 'clamp(1.1rem, 3.5vw, 1.2rem)',
                fontWeight: '700',
                cursor: 'pointer',
                boxShadow: '0 4px 12px rgba(34, 197, 94, 0.3)',
                transition: 'transform 0.2s',
                touchAction: 'manipulation'
              }}
              onMouseDown={(e) => e.currentTarget.style.transform = 'scale(0.98)'}
              onMouseUp={(e) => e.currentTarget.style.transform = 'scale(1)'}
            >
              GOT IT!
            </button>
          </div>
        </div>
      )}

      <style>{`
        @keyframes fadeIn {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        @keyframes slideUp {
          from { 
            opacity: 0;
            transform: translateY(30px);
          }
          to { 
            opacity: 1;
            transform: translateY(0);
          }
        }
        @keyframes bounce {
          0%, 100% { transform: scale(1); }
          50% { transform: scale(1.1); }
        }
      `}</style>

      <div style={{ maxWidth: '28rem', margin: '0 auto' }}>
        <h1 style={{ textAlign: 'center', fontSize: 'clamp(1.8rem, 6vw, 2.4rem)', fontWeight: '700', marginBottom: '0.5rem' }}>
          School Foodcourt
        </h1>
        <p style={{ textAlign: 'center', color: '#64748b', marginBottom: '1.5rem', fontSize: 'clamp(0.9rem, 3vw, 1rem)' }}>
          Tap menu → Fill details → Place order
        </p>

        {msg && (
          <div style={{
            padding: '1rem', 
            borderRadius: '0.75rem', 
            textAlign: 'center', 
            marginBottom: '1.5rem',
            background: msg.includes('successfully') || msg.includes('placed') ? '#dcfce7' : '#fee2e2',
            color: msg.includes('successfully') || msg.includes('placed') ? '#166534' : '#991b1b',
            fontWeight: '600', 
            fontSize: 'clamp(0.95rem, 3vw, 1.1rem)', 
            boxShadow: '0 4px 10px rgba(0,0,0,0.1)'
          }}>
            {msg}
          </div>
        )}

        {myOrders.length > 0 && (
          <div style={{ background: '#fffbeb', border: '2px solid #fbbf24', borderRadius: '0.75rem', padding: '1.25rem', marginBottom: '1.5rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', gap: '0.5rem' }}>
              <h3 style={{ margin: 0, fontSize: 'clamp(1.1rem, 4vw, 1.3rem)', fontWeight: '700' }}>Your Active Orders</h3>
              <button 
                onClick={clearMyPhone}
                style={{ 
                  background: '#fee2e2', 
                  color: '#991b1b', 
                  border: 'none', 
                  padding: '0.5rem 0.9rem', 
                  borderRadius: '0.5rem', 
                  fontSize: 'clamp(0.8rem, 2.5vw, 0.85rem)',
                  cursor: 'pointer',
                  fontWeight: '600',
                  touchAction: 'manipulation',
                  flexShrink: 0
                }}
              >
                Clear
              </button>
            </div>
            {myOrders.map((order) => (
              <div key={order.id} style={{ background: 'white', padding: '1rem', borderRadius: '0.5rem', marginBottom: '0.75rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <span style={{ fontWeight: '600', fontSize: 'clamp(0.95rem, 3vw, 1rem)' }}>{order.name}</span>
                  <span style={{
                    padding: '0.4rem 0.8rem',
                    borderRadius: '999px',
                    fontSize: 'clamp(0.8rem, 2.5vw, 0.85rem)',
                    fontWeight: '600',
                    background: order.status === 'ready' ? '#dcfce7' : '#fef3c7',
                    color: order.status === 'ready' ? '#166534' : '#92400e',
                    whiteSpace: 'nowrap'
                  }}>
                    {order.status === 'ready' ? 'READY!' : 'Preparing...'}
                  </span>
                </div>
                <div style={{ fontSize: 'clamp(0.85rem, 2.5vw, 0.9rem)', color: '#64748b' }}>
                  {order.items.map(it => it.name).join(', ')} • ₱{order.total}
                </div>
              </div>
            ))}
          </div>
        )}

        <div style={{ display: 'grid', gap: '0.75rem', marginBottom: '1.5rem' }}>
          {menu.map((item) => (
            <button 
              key={item.id} 
              onClick={() => addToCart(item)} 
              style={{ 
                padding: '1.1rem', 
                background: 'white', 
                border: '1px solid #e2e8f0', 
                borderRadius: '0.75rem', 
                textAlign: 'left', 
                boxShadow: '0 2px 8px rgba(0,0,0,0.08)', 
                cursor: 'pointer',
                touchAction: 'manipulation'
              }}
            >
              <div style={{ fontWeight: '600', fontSize: 'clamp(0.95rem, 3vw, 1rem)' }}>{item.name}</div>
              <div style={{ fontWeight: '700', fontSize: 'clamp(1.2rem, 4vw, 1.4rem)' }}>₱{item.price}</div>
            </button>
          ))}
        </div>

        {cart.length > 0 && (
          <div style={{ background: 'white', borderRadius: '0.75rem', padding: '1.25rem', marginBottom: '1.5rem', boxShadow: '0 4px 15px rgba(0,0,0,0.1)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', gap: '0.5rem' }}>
              <h3 style={{ margin: 0, fontSize: 'clamp(1rem, 4vw, 1.1rem)' }}>Your Order ({cart.length})</h3>
              <span style={{ fontSize: 'clamp(0.75rem, 2.5vw, 0.85rem)', color: '#dc2626', background: '#fee2e2', padding: '0.4rem 0.8rem', borderRadius: '999px', whiteSpace: 'nowrap' }}>
                Tap to remove
              </span>
            </div>
            {cart.map((item) => (
              <div 
                key={item.cartId} 
                onClick={() => removeFromCart(item.cartId)} 
                style={{ 
                  background: '#f8fafc', 
                  padding: '0.8rem', 
                  borderRadius: '0.5rem', 
                  marginBottom: '0.5rem', 
                  cursor: 'pointer',
                  touchAction: 'manipulation'
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: '500', fontSize: 'clamp(0.9rem, 3vw, 1rem)' }}>
                  <span>• {item.name}</span>
                  <span>₱{item.price}</span>
                </div>
              </div>
            ))}
            <div style={{ fontSize: 'clamp(1.4rem, 5vw, 1.7rem)', fontWeight: '700', textAlign: 'right', marginTop: '1rem' }}>
              Total: ₱{cart.reduce((a, b) => a + b.price, 0)}
            </div>
          </div>
        )}

        <div style={{ background: 'white', borderRadius: '0.75rem', padding: '1.25rem', boxShadow: '0 4px 15px rgba(0,0,0,0.1)' }}>
          <input 
            placeholder="Your name" 
            value={name} 
            onChange={(e) => setName(e.target.value)} 
            style={{ 
              width: '100%', 
              padding: '1rem', 
              marginBottom: '1rem', 
              border: '1px solid #cbd5e1', 
              borderRadius: '0.5rem', 
              fontSize: 'clamp(0.95rem, 3vw, 1rem)',
              boxSizing: 'border-box'
            }} 
          />
          <input 
            placeholder="Phone number" 
            value={phone} 
            onChange={(e) => setPhone(e.target.value)} 
            style={{ 
              width: '100%', 
              padding: '1rem', 
              marginBottom: '1.25rem', 
              border: '1px solid #cbd5e1', 
              borderRadius: '0.5rem', 
              fontSize: 'clamp(0.95rem, 3vw, 1rem)',
              boxSizing: 'border-box'
            }} 
          />
          <button 
            onClick={placeOrder} 
            style={{ 
              width: '100%', 
              background: '#0f172a', 
              color: 'white', 
              padding: '1.2rem', 
              borderRadius: '0.5rem', 
              fontSize: 'clamp(1.1rem, 4vw, 1.2rem)', 
              fontWeight: '600', 
              border: 'none', 
              cursor: 'pointer',
              touchAction: 'manipulation'
            }}
          >
            PLACE ORDER
          </button>
        </div>
      </div>
    </div>
  )
}