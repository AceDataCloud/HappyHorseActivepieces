import { createPiece } from '@activepieces/pieces-framework';
import { generate, imageToVideo, referenceToVideo, videoEdit, getTask, getTasks } from './lib/actions';
import { pieceAuth } from './lib/auth';
export const piece = createPiece({displayName:'HappyHorse',description:'Create, animate and edit HappyHorse videos through Ace Data Cloud and retrieve the original tasks. Independent Ace integration.',logoUrl:'https://cdn.acedata.cloud/2841e8c719.png',authors:['Ace Data Cloud'],minimumSupportedRelease:'0.92.2',auth:pieceAuth,actions:[generate,imageToVideo,referenceToVideo,videoEdit,getTask,getTasks],triggers:[]});
