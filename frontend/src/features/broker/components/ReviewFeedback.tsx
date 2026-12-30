import React from 'react';
import { Text, TouchableOpacity } from 'react-native';
import type { Property } from '../../../types';

type Props = { property: Property; onEdit: (property: Property) => void };

export function ReviewFeedback({ property, onEdit }: Props) {
  return <>
    {property.reviewNote ? <Text className="my-2 text-sm text-amber-900">Admin feedback — {property.reviewNote}</Text> : null}
    {property.status === 'CHANGES_REQUESTED' && (
      <TouchableOpacity className="bg-slate-950 rounded-xl py-3 my-2" onPress={event => {
        event.stopPropagation();
        onEdit(property);
      }}>
        <Text className="text-white text-center font-bold">Edit and resubmit</Text>
      </TouchableOpacity>
    )}
  </>;
}
