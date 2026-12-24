import React from 'react';
import { ActivityIndicator, View } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { ThemeProvider, useAppTheme } from './src/theme/ThemeProvider';
import { NetworkProvider } from './src/contexts/NetworkContext';
import { AuthProvider, useAuth } from './src/contexts/AuthContext';
import { AuctionProvider } from './src/contexts/AuctionContext';
import { AppUpdateBanner } from './src/components/AppUpdateBanner';
import { AuthScreen } from './src/screens/AuthScreen';
import { DashboardScreen } from './src/screens/DashboardScreen';
import { PlayersScreen } from './src/screens/PlayersScreen';
import { TeamsScreen } from './src/screens/TeamsScreen';
import { GameGuideScreen } from './src/screens/GameGuideScreen';
import { ProfileSettingsScreen } from './src/screens/ProfileSettingsScreen';
import { AboutSupportScreen } from './src/screens/AboutSupportScreen';
import { LobbyScreen } from './src/screens/LobbyScreen';
import { AuctionArenaScreen } from './src/screens/AuctionArenaScreen';
import { SummaryScreen } from './src/screens/SummaryScreen';
import { AdminScreen } from './src/screens/AdminScreen';

const Stack = createNativeStackNavigator();
const Tab = createBottomTabNavigator();

function MainTabs() {
  const { colors } = useAppTheme();

  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
          borderTopWidth: 1,
          height: 64,
          paddingBottom: 8,
          paddingTop: 6,
        },
        tabBarLabelStyle: {
          fontSize: 10,
          fontWeight: '600',
        },
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarIcon: ({ color, size }) => {
          const iconMap: Record<string, keyof typeof Ionicons.glyphMap> = {
            AuctionHub: 'hammer',
            Players: 'people',
            Teams: 'shield',
            Guide: 'book',
            Profile: 'person-circle',
          };
          return <Ionicons name={iconMap[route.name] || 'ellipse'} size={size} color={color} />;
        },
      })}
    >
      <Tab.Screen name="AuctionHub" component={DashboardScreen} options={{ title: 'Auction' }} />
      <Tab.Screen name="Players" component={PlayersScreen} options={{ title: 'Players' }} />
      <Tab.Screen name="Teams" component={TeamsScreen} options={{ title: 'Teams' }} />
      <Tab.Screen name="Guide" component={GameGuideScreen} options={{ title: 'Guide' }} />
      <Tab.Screen name="Profile" component={ProfileSettingsScreen} options={{ title: 'Profile' }} />
    </Tab.Navigator>
  );
}

function RootNavigator() {
  const { user, loading } = useAuth();
  const { colors, isDark } = useAppTheme();

  if (loading) {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: colors.bg,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <ActivityIndicator size="large" color={colors.accent} />
      </View>
    );
  }

  return (
    <>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <AppUpdateBanner />
      <NavigationContainer>
        {!user ? (
          <Stack.Navigator screenOptions={{ headerShown: false }}>
            <Stack.Screen name="Auth" component={AuthScreen} />
          </Stack.Navigator>
        ) : (
          <Stack.Navigator screenOptions={{ headerShown: false }}>
            <Stack.Screen name="MainTabs" component={MainTabs} />
            <Stack.Screen name="Lobby" component={LobbyScreen} />
            <Stack.Screen name="AuctionArena" component={AuctionArenaScreen} />
            <Stack.Screen name="Summary" component={SummaryScreen} />
            <Stack.Screen name="AboutSupport" component={AboutSupportScreen} />
            <Stack.Screen name="Admin" component={AdminScreen} />
          </Stack.Navigator>
        )}
      </NavigationContainer>
    </>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <NetworkProvider>
          <AuthProvider>
            <AuctionProvider>
              <RootNavigator />
            </AuctionProvider>
          </AuthProvider>
        </NetworkProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
