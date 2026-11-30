import React, { useCallback, useEffect, useRef, useState } from 'react';
import Navbar from './components/Navbar';
import InventoryView from './components/InventoryView';
import HomeView from './components/HomeView';
import HelpView from './components/HelpView';
import Footer from './components/Footer';
import LoginView from './components/LoginView';
import SignupView from './components/SignupView';
import * as authApi from './api/auth';
import * as itemsApi from './api/items';
import * as locationsApi from './api/locations';
import { advanceSessionVersion, setUnauthorizedHandler } from './api/request';
import './PublicPages.css';
import './AuthViews.css';

// Turns the flat list from the API into the nested tree InventoryView uses.
function buildTree(locations, items = []) {
  const nodes = new Map(
    locations.map(l => [
      l.id,
      { id: String(l.id), name: l.name, type: 'location', children: [], items: [] }
    ])
  );
  const roots = [];

  locations.forEach(l => {
    const node = nodes.get(l.id);
    if (l.parentId === null) roots.push(node);
    else nodes.get(l.parentId)?.children.push(node);
  });

  items.forEach(item => {
    const targetNode = nodes.get(item.locationId);
    if (targetNode) {
      targetNode.items.push({
        id: String(item.id),
        name: item.name,
        description: item.description,
        quantity: item.quantity,
        locationId: item.locationId,
        categoryId: item.categoryId
      });
    }
  });

  return roots;
}

function App() {
  const [user, setUser] = useState(null);
  const [isCheckingSession, setIsCheckingSession] = useState(true);
  const [isAuthBusy, setIsAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');
  const [authNotice, setAuthNotice] = useState('');
  const [currentView, setCurrentView] = useState('home');
  const [inventory, setInventory] = useState([]);
  const [loadError, setLoadError] = useState('');

  const sessionRef = useRef(0);
  const authBusyRef = useRef(false);
  const inventoryRequestRef = useRef(0);

  const isLoggedIn = user !== null;

  const resetSession = useCallback(nextUser => {
    sessionRef.current += 1;
    inventoryRequestRef.current += 1;
    advanceSessionVersion();

    setUser(nextUser);
    setInventory([]);
    setLoadError('');
    setAuthError('');
    setAuthNotice('');
  }, []);

  const handleSessionExpired = useCallback(() => {
    if (authBusyRef.current) return;

    resetSession(null);
    setAuthNotice('Your session has expired. Please log in again.');
    setCurrentView('login');
  }, [resetSession]);

  useEffect(() => {
    setUnauthorizedHandler(handleSessionExpired);

    return () => {
      setUnauthorizedHandler(null);
    };
  }, [handleSessionExpired]);

  useEffect(() => {
    let cancelled = false;

    async function restoreSession() {
      try {
        const currentUser = await authApi.getCurrentUser();

        if (cancelled) return;

        resetSession(currentUser);
      } catch (error) {
        if (cancelled) return;

        resetSession(null);

        if (error.status !== 401) {
          setAuthError('Could not verify your session. Please try logging in again.');
        }
      } finally {
        if (!cancelled) {
          setIsCheckingSession(false);
        }
      }
    }

    restoreSession();

    return () => {
      cancelled = true;
    };
  }, [resetSession]);

  function beginAuthOperation() {
    if (isCheckingSession || authBusyRef.current) {
      throw new Error('Please wait for the current authentication request');
    }

    authBusyRef.current = true;
    setIsAuthBusy(true);
    setAuthError('');
    setAuthNotice('');
  }

  function finishAuthOperation() {
    authBusyRef.current = false;
    setIsAuthBusy(false);
  }

  async function handleLogin(identifier, password) {
    beginAuthOperation();

    try {
      const authenticatedUser = await authApi.login(identifier, password);

      resetSession(authenticatedUser);
      setCurrentView('inventory');
    } finally {
      finishAuthOperation();
    }
  }

  async function handleSignup(username, email, password) {
    beginAuthOperation();

    try {
      await authApi.register(username, email, password);

      try {
        const authenticatedUser = await authApi.login(username, password);

        resetSession(authenticatedUser);
        setCurrentView('inventory');
      } catch {
        resetSession(null);
        setAuthNotice('Your account has been created. Please log in.');
        setCurrentView('login');
      }
    } finally {
      finishAuthOperation();
    }
  }

  async function handleLogout() {
    if (isCheckingSession || authBusyRef.current) return;

    beginAuthOperation();
    inventoryRequestRef.current += 1;
    advanceSessionVersion();

    try {
      await authApi.logout();

      resetSession(null);
      setCurrentView('home');
    } catch {
      try {
        const currentUser = await authApi.getCurrentUser();

        resetSession(currentUser);
        setAuthError('Could not log out. Please try again.');
      } catch (error) {
        resetSession(null);
        setCurrentView('login');

        if (error.status === 401) {
          setAuthNotice('You are no longer logged in.');
        } else {
          setAuthError('Could not confirm logout. Please log in again to verify your session.');
        }
      }
    } finally {
      finishAuthOperation();
    }
  }

  function navigateTo(view) {
    if (isCheckingSession || authBusyRef.current) return;

    setAuthError('');
    setAuthNotice('');

    if (view === 'inventory' && !isLoggedIn) {
      setAuthNotice('Please log in to access your inventory.');
      setCurrentView('login');
      return;
    }

    if (isLoggedIn && (view === 'login' || view === 'signup')) {
      setCurrentView('inventory');
      return;
    }

    setCurrentView(view);
  }

  const sessionVersion = sessionRef.current;

  // Load inventory only for the current authenticated session.
  const refreshLocations = useCallback(async () => {
    if (
      !isLoggedIn ||
      authBusyRef.current ||
      sessionVersion !== sessionRef.current
    ) {
      return;
    }

    const requestId = ++inventoryRequestRef.current;

    function isCurrentRequest() {
      return (
        sessionVersion === sessionRef.current &&
        requestId === inventoryRequestRef.current &&
        !authBusyRef.current
      );
    }

    try {
      const [locationsData, itemsData] = await Promise.all([
        locationsApi.fetchLocations(),
        itemsApi.fetchItems()
      ]);

      if (!isCurrentRequest()) return;

      setInventory(buildTree(locationsData, itemsData));
      setLoadError('');
    } catch (error) {
      if (!isCurrentRequest()) return;

      setLoadError(error.message || 'Could not load inventory');
      throw error;
    }
  }, [isLoggedIn, sessionVersion]);

  useEffect(() => {
    if (
      currentView !== 'inventory' ||
      !isLoggedIn ||
      isCheckingSession ||
      isAuthBusy
    ) {
      return;
    }

    refreshLocations().catch(() => {
      // The inventory-loading error is handled by refreshLocations.
    });
  }, [
    currentView,
    isLoggedIn,
    isCheckingSession,
    isAuthBusy,
    refreshLocations
  ]);

  return (
    <div className="public-app">
      {!isCheckingSession && (
        <Navbar
          isLoggedIn={isLoggedIn}
          user={user}
          isAuthBusy={isAuthBusy}
          onLogout={handleLogout}
          currentView={currentView}
          setCurrentView={navigateTo}
        />
      )}

      <main className="public-main">
        <div className="public-main-inner">
          {isCheckingSession ? (
            <p role="status">Checking your session...</p>
          ) : (
            <>
              {authError && (
                <p className="auth-error" role="alert">
                  {authError}
                </p>
              )}

              {authNotice && (
                <p className="auth-notice" role="status">
                  {authNotice}
                </p>
              )}

              {currentView === 'home' && (
                <HomeView
                  isLoggedIn={isLoggedIn}
                  setCurrentView={navigateTo}
                />
              )}

              {currentView === 'inventory' && isLoggedIn && (
                isAuthBusy ? (
                  <p role="status">Please wait...</p>
                ) : (
                  <>
                    {loadError && (
                      <p className="auth-error" role="alert">
                        {loadError}
                      </p>
                    )}

                    <InventoryView
                      key={sessionVersion}
                      inventory={inventory}
                      refreshLocations={refreshLocations}
                    />
                  </>
                )
              )}

              {currentView === 'help' && (
                <HelpView
                  isLoggedIn={isLoggedIn}
                  setCurrentView={navigateTo}
                />
              )}

              {currentView === 'signup' && !isLoggedIn && (
                <SignupView
                  onSignup={handleSignup}
                  setCurrentView={navigateTo}
                />
              )}

              {currentView === 'login' && !isLoggedIn && (
                <LoginView
                  onLogin={handleLogin}
                  setCurrentView={navigateTo}
                />
              )}
            </>
          )}
        </div>
      </main>

      <Footer />
    </div>
  );
}

export default App;
