import { Platform } from 'react-native';

export const cloudinaryService = {
    /**
     * Upload an image to Cloudinary using unsigned upload
     * @param uri Local URI of the image
     * @param folder Folder name in Cloudinary (e.g., 'avatars', 'groups')
     * @returns The secure URL of the uploaded image
     */
    uploadImage: async (uri: string, folder: string = 'avatars'): Promise<string> => {
        const cloudName = process.env.EXPO_PUBLIC_CLOUDINARY_CLOUD_NAME?.trim();
        const uploadPreset = 'split-bill';

        if (!cloudName) {
            throw new Error('Cloudinary Cloud Name missing in .env.');
        }

        const formData = new FormData();
        formData.append('upload_preset', uploadPreset);
        formData.append('folder', folder);

        if (Platform.OS === 'web') {
            // On Web, we need to fetch the local URI and convert it to a blob
            const response = await fetch(uri);
            const blob = await response.blob();
            formData.append('file', blob);
        } else {
            // On Native (iOS/Android), we use the traditional object format
            const filename = uri.split('/').pop();
            const match = /\.(\w+)$/.exec(filename || '');
            const type = match ? `image/${match[1]}` : 'image/jpeg';

            formData.append('file', {
                uri,
                name: filename || 'upload.jpg',
                type,
            } as any);
        }

        try {
            const response = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/upload`, {
                method: 'POST',
                body: formData,
            });

            const data = await response.json();

            if (!response.ok || data.error) {
                console.error('Cloudinary Error Detail:', data.error);
                throw new Error(data.error?.message || 'Upload failed');
            }

            return data.secure_url;
        } catch (error) {
            console.error('Cloudinary Request Error:', error);
            throw error;
        }
    }
};
