/// <reference types="react" />
declare module 'lucide-react';
declare namespace JSX {
  interface Element extends React.ReactElement<any, any> { }
  interface IntrinsicElements {
    [elemName: string]: any;
  }
}

