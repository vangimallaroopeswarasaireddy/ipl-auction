import React, { createContext, useContext, useEffect, useState } from 'react';
import NetInfo from '@react-native-community/netinfo';

interface NetworkContextValue {
  isConnected: boolean;
  isInternetReachable: boolean;
  connectionType: string;
  reconnectedAt: number | null;
}

const NetworkContext = createContext<NetworkContextValue>({
  isConnected: true,
  isInternetReachable: true,
  connectionType: 'unknown',
  reconnectedAt: null,
});

export function NetworkProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<NetworkContextValue>({
    isConnected: true,
    isInternetReachable: true,
    connectionType: 'unknown',
    reconnectedAt: null,
  });

  useEffect(() => {
    let wasDisconnected = false;
    const unsubscribe = NetInfo.addEventListener((netState) => {
      const connected = Boolean(netState.isConnected);
      const reachable = netState.isInternetReachable !== false;
      const online = connected && reachable;
      let reconnectedAt: number | null = null;
      if (online && wasDisconnected) {
        reconnectedAt = Date.now();
      }
      wasDisconnected = !online;

      setState((prev) => ({
        isConnected: connected,
        isInternetReachable: reachable,
        connectionType: netState.type || 'unknown',
        reconnectedAt: reconnectedAt ?? prev.reconnectedAt,
      }));
    });

    return () => unsubscribe();
  }, []);

  return <NetworkContext.Provider value={state}>{children}</NetworkContext.Provider>;
}

export function useNetwork() {
  return useContext(NetworkContext);
}
