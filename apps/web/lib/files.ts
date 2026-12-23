import { ApiError } from './api.ts';

/** A place for one file, straight in storage. */
export interface Slot {
  id: string;
  url: string;
}

export const putFile = ({ url }: Slot, file: File, onProgress: (sent: number) => void) =>
  new Promise<void>((resolve, reject) => {
    // `fetch` cannot say how much has been sent.
    const request = new XMLHttpRequest();
    request.upload.onprogress = ({ loaded }) => {
      onProgress(loaded);
    };
    request.onload = () => {
      if (request.status < 300) resolve();
      else reject(new ApiError());
    };
    request.onerror = () => {
      reject(new ApiError());
    };
    request.open('PUT', url);
    // Without a type, or the browser would add one that is not part of the signed link.
    request.send(new Blob([file]));
  });
