import { useEffect } from 'react';
import { useSetAtom } from 'jotai';
import { isPublicNodeAtom } from '../state/global/system';

// Declare qortalRequest as a global function (provided by Qortal runtime)

/**
 * Hook to initialize and fetch the public node status at app startup
 * This should be called once at the app root level
 */
export const useInitializePublicNode = () => {
  const setIsPublicNode = useSetAtom(isPublicNodeAtom);

  useEffect(() => {
    const fetchPublicNodeStatus = async () => {
      try {
        const isPublicNode = await qortalRequest({
          action: 'IS_USING_PUBLIC_NODE',
        });
        setIsPublicNode(Boolean(isPublicNode));
      } catch (error) {
        console.error('Error fetching public node status:', error);
        // Default to false on error
        setIsPublicNode(false);
      }
    };

    fetchPublicNodeStatus();
  }, [setIsPublicNode]);
};

