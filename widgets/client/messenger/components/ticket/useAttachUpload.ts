import * as React from 'react';

import uploadHandler from '../../../uploadHandler';
import { connection } from '../../connection';
import { uploadErrorMessage } from './uploadErrorMessage';
import { attachAcceptAttribute } from './attachAccept';

export interface FileWithUrl extends File {
  url?: string;
}

// 작은 📎 버튼으로 파일을 골라 바로 올리고, 올라간 파일 목록을 부모(files/handleFiles)에 넘긴다.
// 티켓 진행 상황 입력창과 티켓 제출 화면, 새 탭 티켓 화면이 함께 쓴다.
// allowedFileTypes를 넘기지 않으면 메신저 연동 설정(connection)의 값을 쓴다 — 새 탭은 연결이 없어 직접 넘긴다.
export const useAttachUpload = (
  files: FileWithUrl[],
  handleFiles?: (files: FileWithUrl[]) => void,
  allowedFileTypes?: string[],
) => {
  const inputRef = React.useRef<HTMLInputElement>(null);
  const filesRef = React.useRef<FileWithUrl[]>(files);
  const [uploading, setUploading] = React.useState(0);

  filesRef.current = files;

  const allowedTypes: string[] =
    allowedFileTypes || connection.data?.messengerData?.allowedFileTypes || [];
  // 형식 이름만 넣으면 브라우저가 모르는 hwp 등을 고를 수 없어 확장자도 함께 넣는다
  const accept = attachAcceptAttribute(allowedTypes);

  const openPicker = () => inputRef.current?.click();

  const onPick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files;

    if (!picked || picked.length === 0 || !handleFiles) {
      return;
    }

    setUploading((count) => count + picked.length);

    uploadHandler({
      files: picked,
      beforeUpload: () => undefined,
      afterUpload({ response, fileInfo }: { response: any; fileInfo: any }) {
        setUploading((count) => Math.max(0, count - 1));
        // 같은 이름 파일은 새로 올린 것으로 바꾼다
        const next = [
          ...filesRef.current.filter((file) => file.name !== fileInfo.name),
          { ...fileInfo, url: response } as FileWithUrl,
        ];
        filesRef.current = next;
        handleFiles(next);
      },
      onError: (message: string) => {
        setUploading((count) => Math.max(0, count - 1));
        alert(uploadErrorMessage(message));
      },
    });

    e.target.value = '';
  };

  const removeFile = (name: string) => {
    if (handleFiles) {
      handleFiles(files.filter((file) => file.name !== name));
    }
  };

  return { inputRef, accept, uploading, openPicker, onPick, removeFile };
};
