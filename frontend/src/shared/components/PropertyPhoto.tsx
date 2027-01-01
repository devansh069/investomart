import React, { useState } from 'react';
import { Image, type ImageProps } from 'react-native';

const successful = new Map<string, string>();

function candidates(uri: string) {
  const match = uri.match(/^(https:\/\/investormart\.s3\.ap-south-1\.amazonaws\.com\/)(?:property_folder\/[^/]+|galery_image)\/([^/]+)$/i);
  if (!match) return [uri];
  const [, base, filename] = match;
  return [...new Set([successful.get(uri) || uri, uri,
    base + 'property_folder/property_gallary/' + filename,
    base + 'galery_image/' + filename])];
}

type Props = Omit<ImageProps, 'source'> & { source: { uri: string }; className?: string };

export function PropertyPhoto(props: Props) {
  return <PhotoAttempt key={props.source.uri} {...props} />;
}

function PhotoAttempt({ source, onLoad, onError, ...props }: Props) {
  const [urls] = useState(() => candidates(source.uri));
  const [index, setIndex] = useState(0);
  return <Image fadeDuration={0} resizeMethod="resize" {...props} source={{ uri: urls[index], cache: 'force-cache' }}
    onLoad={event => {
      if (index > 0) successful.set(source.uri, urls[index]);
      onLoad?.(event);
    }}
    onError={event => {
      if (index + 1 < urls.length) setIndex(index + 1);
      else onError?.(event);
    }}
  />;
}
