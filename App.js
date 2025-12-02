import React from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createStackNavigator } from '@react-navigation/stack';
import BroadcastScreen from './screens/BroadcastScreen';

const Stack = createStackNavigator();

export default function App() {
  return (
    <NavigationContainer>
      <Stack.Navigator>
        <Stack.Screen name="Broadcast" component={BroadcastScreen} />
      </Stack.Navigator>
    </NavigationContainer>
  );
}