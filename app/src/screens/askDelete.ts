import { Alert } from 'react-native';

/** Asks once, deletes, then calls `after`. Nothing is deleted without the red button. */
export function askDelete(name: string, what: string, remove: () => void, after?: () => void) {
  Alert.alert(`Delete ${name}?`, `${what} will be deleted from this device. You can’t undo this.`, [
    { text: 'Cancel', style: 'cancel' },
    {
      text: 'Delete', style: 'destructive',
      onPress: () => {
        try {
          remove();
        } catch (error) {
          return Alert.alert(`${name} wasn’t fully deleted`, error instanceof Error ? error.message : String(error));
        }
        after?.();
      },
    },
  ]);
}
