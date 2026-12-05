import { createPiece } from '@activepieces/pieces-framework';
import { generate, imageToVideo, referenceToVideo, videoEdit, getTask, getTasks } from './lib/actions';
import { pieceAuth } from './lib/auth';
export const piece = createPiece({displayName:'HappyHorse',description:'Create, animate and edit HappyHorse videos through Ace Data Cloud and retrieve the original tasks. Independent Ace integration.',logoUrl:'https://img.alicdn.com/imgextra/i1/O1CN01HtmeRD1ubFJYSMwQf_!!6000000006055-2-tps-160-160.png',authors:['Ace Data Cloud'],minimumSupportedRelease:'0.92.2',auth:pieceAuth,actions:[generate,imageToVideo,referenceToVideo,videoEdit,getTask,getTasks],triggers:[]});
