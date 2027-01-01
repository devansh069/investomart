import React from 'react';
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

export function PlanArtwork() {
  return (
    <Svg width="100%" height="100%" viewBox="0 0 160 176" preserveAspectRatio="xMaxYMax meet">
      <Defs>
        <LinearGradient id="roof" x1="0%" y1="0%" x2="0%" y2="100%">
          <Stop stopColor="#60ddba" /><Stop offset="1" stopColor="#047469" />
        </LinearGradient>
        <LinearGradient id="wall" x1="0%" y1="0%" x2="90%" y2="100%">
          <Stop stopColor="#ffffff" /><Stop offset="1" stopColor="#b3ccda" />
        </LinearGradient>
        <LinearGradient id="light" x1="0%" y1="0%" x2="0%" y2="100%">
          <Stop stopColor="#fff7cd" /><Stop offset="1" stopColor="#ffb542" />
        </LinearGradient>
      </Defs>
      <Circle cx="138" cy="124" r="117" fill="#308c89" opacity=".13"/>
      <Circle cx="127" cy="139" r="88" fill="#50deba" opacity=".13"/>
      <Circle cx="107" cy="108" r="62" fill="#66edd0" opacity=".09"/>
      <Path d="M4 176Q5 152 28 152H160V176" fill="#236668"/>
      <Ellipse cx="99" cy="151" rx="73" ry="6" fill="#072031" opacity=".65"/>
      <Rect x="29" y="143" width="126" height="8" rx="4" fill="#82c5bb"/>
      <Path d="M56 143V97L85 67 113 97V143Z" fill="url(#wall)"/>
      <Path d="M113 97H144V143H113Z" fill="#7297aa"/>
      <Path d="M84 62L124 66 153 98H112Z" fill="url(#roof)"/>
      <Path d="M50 98L84 62 115 98H151" stroke="#06374a" strokeWidth="7" strokeLinejoin="round" strokeLinecap="round" fill="none"/>
      <Path d="M50 96L84 60 115 96H151" stroke="url(#roof)" strokeWidth="5" strokeLinejoin="round" strokeLinecap="round" fill="none"/>
      <Rect x="75" y="114" width="20" height="29" rx="1" fill="url(#light)" stroke="#465875" strokeWidth="3"/>
      <Path d="M85 115V144M75 128H95" stroke="#946c42" strokeWidth="1.6"/>
      <Rect x="69" y="110" width="32" height="6" rx="2" fill="#145968"/>
      {[[78,86],[121,105],[121,125]].map(([x,y]) => <G key={y} x={x} y={y}>
        <Rect width="13" height="15" rx="1" fill="url(#light)" stroke="#506982" strokeWidth="1.6"/>
        <Path d="M6.5 0V15M0 7H13" stroke="#b48c57"/>
      </G>)}
      {[[41,117,1],[28,132,.52],[148,127,.72]].map(([x,y,k]) =>
        <G key={x} x={x} y={y} scale={k}>
          <Ellipse rx="11" ry="24" fill="url(#roof)"/>
          <Path d="M0 27V-7M0 9L-6 2M0 4L5-1" stroke="#154455" strokeWidth="2" strokeLinecap="round"/>
        </G>)}
    </Svg>
  );
}
