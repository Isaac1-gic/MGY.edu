		let db = null;
        let scrolled;
        const today = new Date().toISOString().split('T')[0];
        let requestURL = 'https://script.google.com/macros/s/AKfycbxp11rUqcpJotJ9ne1xJmeGS1ClWhWCYyyhwkNcyp7RGyZkpo284PM6WsEg7XWjg6AL/exec';
        const todaycheck = new Date().toISOString().split('T')[0];
        const errorMessage = document.getElementById('errorMessage');
        const successMessage = document.getElementById('successMessage');
		const textarea = document.getElementById('textprompt-chat');
		const activeChat = document.getElementById("active-user");
		const activeUserImg = document.getElementById("active-user-img")
		const activeStatusElm = document.getElementById("activeStatusElm");
		let profileImg;
		let img;
		let userkey;
		let lastSeenMsg = {}
		let activeScreen;
		let chatPath;
		let notification;
		let tempPost = {types : []}
		let firstMsg = false;
        let userData = {userInfo:{'Country code': '265'},
						freinds: 'initialized',
						messageBox: 'initialized'	   
			};
        let mgy = {};
		const oldMsg = {};
		let activeKey = 'mgyPosts';
        let timeStamp = Date.now();
		let SPACE_TIME = 30000;
		let deferredInstallPrompt = null;
		let installAsked = false;

window.addEventListener('beforeinstallprompt', (e) => {    
	e.preventDefault();            
    deferredInstallPrompt = e;        
    maybeShowInstall();                 
});




        
        function showAlert() {
            alert('Welcome to Web School! Registration is opening soon.');
			switchPage("homePage")
        }
        function toggleMenu() {
            document.getElementById('main-nav').classList.toggle('active');
        }
        async function closeMenuOnMobile(id) {
			
            if (window.innerWidth <= 768) {
                document.getElementById('main-nav').classList.remove('active');
            }
			await switchPage(id)
        }
		async function create_update_account(){
			const formBt = document.getElementById('sgnBt')
			const form = document.getElementById('form')
			function handleLoginFailure(username,err) {
				if (username == 'Show Error') {
					alert('Failed: '+ err)
				}else{
					alert('Failed to create account!');	
				}
			    formBt.disabled = false;
				formBt.innerText = "Sign";
			}
				
					formBt.disabled = true;
					formBt.innerText = "Checking...";
			
					try{
						await signInWithEmailAndPassword(userData.userInfo['Email'] || userData.userInfo['username'].replaceAll(' ','').toLowerCase()+'@mgy.com', userData.userInfo['Password'].toLowerCase(),false)
						delete userData.userInfo['Password']
						const userNow = userAuth.currentUser; 

						if (userNow) {
							userkey = userNow.uid;
							path = ref(database,`users/${userkey}`)
							await set(path,userData)
							await saveData('key',userkey)
							await saveData('userData',userData)
							alert("Success! Welcome to MGY.");
							await adddbListener(10)
							switchPage("chatPage");
							edit()
							setTimeout(() => {
							    location.reload();
							}, 5000);
						}else {
							handleLoginFailure()
						}
					} catch (e){
						if (e.code === 'auth/email-already-in-use') {
						    alert("That username is already taken!");
							return
					    }
						console.warn(e)
						handleLoginFailure(userData.userInfo['username'],e)
					}
		}
		async function EmailAndPassword(currentU,currentP){
			const userCredential  = await signInWithEmailAndPassword(currentU.endsWith('.com') ? currentU : currentU.replaceAll(' ','')+'@mgy.com',currentP,true)
			userData = {userInfo:{'Country code': '265'},
						freinds: 'initialized',
						messageBox: 'initialized'	   
			};
			await saveData('userData', userData);
	        userkey = userCredential.user.uid;
			path = ref(database,`users/${userkey}`)
			const snapshot = await get(path);
			return await snapshot.val();    
			
		}

		async function login() {
			const logInFm = document.getElementById("loginForm");
			const loginBtn = document.getElementById("login-btn");
			
			function handleLoginFailure(username,err) {
				if (username == 'Show Error') {
					alert('Failed: '+ err)
				}else{ 
					alert("Wrong username or password.");	
				}
			    loginBtn.disabled = false;
				loginBtn.innerText = "Login";
			}
			
				
				const currentU = document.getElementById("usernameS").value.replaceAll(' ','').toLowerCase();
				const currentP = document.getElementById("passwordS").value.replaceAll(' ','').toLowerCase();
				try {
					if (currentU == "guestg") {
						alert("Create your account. Or login to your account.");
						return
					}
					loginBtn.innerText = "Checking...";
					loginBtn.disabled = true;
					data = await EmailAndPassword(currentU,currentP)
					if (!data) {
						handleLoginFailure(currentU,'Get -> :'+data)
						return
					}
					userData = data
					await saveData('userData', data);
					switchPage("homePage")
					await adddbListener(10)
					setTimeout(() => {
					    location.reload();
					}, 5000);
					
			    } catch (err) {
			        console.error(err);
			        handleLoginFailure(currentU,err);
			    }
			
			
			
		}
		async function switchPage(pageId,id){
			document.getElementsByName('page').forEach(pg =>{
				pg.hidden = true
			})
			
			if(id == 'newAcnt'){
				document.getElementById(pageId).hidden = false
				edit('new')
				return
			}
			else if ((userkey == "user_mocTODygmygm@GtseuG" || !userkey || !userData.userInfo['username']) && pageId != "signPage"){
				switchPage("signPage")
				fetch('https://mgy-edu.onrender.com/login')
				alert('Use your Full name if you did not include email on your account creation.')
				return
			}
			const page = document.getElementById(pageId)
			page.hidden = false
			if (pageId == "chatPage"){
				manageChat()
			}else if (pageId == "profilePage"){
				if(id){
					profileUpdater(id,true)
					return
				}
				setupImageUpload('profile-input', 'profile-img-preview');
                setupImageUpload('cover-input', 'cover-img-preview');
                profileUpdater(userData)
			}else if (pageId == "homePage") {
				activeKey = "mgyPosts";
			}else if (pageId == "coursesPage") {
				listCourses()
				activeKey = "courses"
			}
		}

		async function edit(job){
			const hide = document.getElementById("editProfile")
			hide.hidden = false
			if (job == 'edit'){
				document.getElementById("edit").classList.add('active')
				const inputs = document.getElementsByName('input')
				let i = 0
				const noEdit = [0,1,2,4,5,8]
				inputs.forEach(input => {
					if (noEdit.includes(i)){
						input.hidden = true
					}
					i ++
				})
				const SignBt = document.getElementById("sgnBt")
				SignBt.innerText = 'Done'
				SignBt.addEventListener('click',async (e) =>{
					profileUpdater(userkey)
					path = ref(database,`users/${userkey}`)
					await set(path,userData)
					hide.hidden = true
					await saveData('key',userkey)
					
				})
			}else if(job == 'new'){
				userData = {userInfo:{'Country code': '265'},
							freinds: 'initialized',
							messageBox: 'initialized'	   
				};
				await saveData('userData',userData)
				document.getElementsByName('show').forEach(show =>{
					show.hidden = true
				})
			}else{
				document.getElementsByName('show').forEach(show =>{
					show.hidden = false
				})
				hide.hidden = true
				profileUpdater(userkey)
			}
		}

		async function message(user,id){
			console.log(userkey , user)
			if(userkey == id){
				alert('Oooh! Why you wanna message yourself?');
				return;
			} 
			let chatKey = `${id}-${userkey}`
			const freindKey = `${userkey}-${id}`
			activeKey = chatKey;
			userData['messageBox'] = userData['messageBox'] == 'initialized' ? {}:userData['messageBox']
			if (!userData['messageBox'][chatKey] && !userData['messageBox'][freindKey]){
				userData['messageBox'][chatKey] = user.userInfo.username
				
				const WelcomeMsg = {
									    "chatId": Date.now(),
									    "imgUrl": "android-chrome-192x192.png1776856358198",
									    "prompt": intro,
									    "senderId": "IGC",
									    "types": [
									        "textMsg"
									    ],
									    "userkey": "user_m978987978i"
									}
				try{
					setTimeout(() =>{
						activeUserImg.src = getOptimizedImageUrl(user.userInfo["profile-img-preview"] || '/img/mgyG.jpg','S')	
					},500)
					chatPath = ref(database,'messages/'+chatKey)
					await push(chatPath,WelcomeMsg)
					user_ref = ref(database,`users/${userkey}/messageBox/${chatKey}`)
					await set(user_ref,user.userInfo.username)
					user_ref = ref(database,`users/${id}/messageBox/${chatKey}`)
					await set(user_ref,userData.userInfo.username)
					manageChat(chatKey)
					return;
				} catch (error) {console.warn(error)}
			}
			chatbox(userData['messageBox'][chatKey] || userData['messageBox'][freindKey])
			switchPage('chatHome')
			activeChat.textContent = user.userInfo.username;
			setTimeout(() =>{
				activeUserImg.src = getOptimizedImageUrl(user.userInfo["profile-img-preview"] || '/img/mgyG.jpg','S')	
			},100)
			
			
		}

		async function getUser(userKey,users={}) {
			if(users[userKey]){
				return users[userKey]
			}
			try{
				user_ref = ref(database,'users/'+userKey+'/userInfo')
				const snapshot = await get(user_ref)
				const user = snapshot.val()
				users[userKey] = user
				return user
			} catch (error) {console.warn(error)}
		}
		async function profileUpdater(userId,get=false){
			if(get){
				const msg = document.getElementById("message")
				msg.hidden = false
				
				document.getElementById("edit").hidden = true
				document.getElementsByName('lebel').forEach(lebel =>{
					lebel.hidden = true
				})
				document.getElementsByName('input').forEach(lebel =>{
					lebel.hidden = true
				})
				user = userId == userkey ? userData:{userInfo: await getUser(userId), freinds: 
'initialized'}
				msg.onclick = () =>{
					message(user,userId)
				}
			}else{
				user = userData;
			}
			document.getElementById('user').textContent = user["userInfo"]['username']
			document.getElementById('friends').textContent = user['freinds']== 'initialized' ? '0' + " Friends" : user['freinds'].length + " Friends"
			document.getElementById('bio').innerHTML = await cleanHTML(user["userInfo"]['Bio'] || "Today is your tomorrow history. If you are genius enough, make your famous history today.")
			if(user["userInfo"]['profile-img-preview']){
				document.getElementById('pro-img').src = getOptimizedImageUrl(user["userInfo"]['profile-img-preview'])
				document.getElementById('profile-img-preview').src = getOptimizedImageUrl(user["userInfo"]['profile-img-preview'],'M')
			}else{
				document.getElementById('profile-img-preview').src = '/img/mwflag.png'
			}
			if(user["userInfo"]['cover-img-preview']){
				document.getElementById('cover-img-preview').src = getOptimizedImageUrl(user["userInfo"]['cover-img-preview'],'L')
			}else {
				document.getElementById('cover-img-preview').src = '/img/mgyG.jpg'
			}
			document.getElementById('email').textContent = user["userInfo"]['Email']
			document.getElementById('phone-number').textContent = user["userInfo"]['Country code'] + user["userInfo"]['Phone number']
			document.getElementById('dob').textContent = user["userInfo"]['DOB']
			document.getElementById('sex').textContent = user["userInfo"]['Sex']
			document.getElementById('district').textContent = user["userInfo"]['District']
			document.getElementById('work').innerHTML = await cleanHTML(user["userInfo"]['Work'])
			document.getElementById('mgy-role').textContent = user["userInfo"]['MGY role']
			document.getElementById('edu-level').textContent = user["userInfo"]['Educational level']
			
			
		}

		async function updateProfile(key,value){
			if(!key && !value) return
			userData["userInfo"][key] = value
			if (key == 'Password' && userData["userInfo"]['First name'] && userData["userInfo"]['Last name']){
				userData["userInfo"]['username'] = `${userData["userInfo"]['First name']} ${userData["userInfo"]['Last name']}`
			}
			
		}

		/**
		* HANDLER FOR IMAGE UPLOADS
		* @param {string} inputId - The ID of the hidden file input
		* @param {string} previewId - The ID of the img element to update
		*/
		async function setupImageUpload(inputId, previewId) {
			const input = document.getElementById(inputId);
			let preview;
			if (previewId){
				preview = document.getElementById(previewId);
				
			}
			input.addEventListener('change', async function() {
				const file = input.files[0];
				
				if (file) {
					// 1. Basic Validation (Size check example)
					if (file.size > 1024 * 1024) {
						alert("File is too large (max 1MB)");
						return;
					}
					try {
						
						
						imgUrl = await uploadToCloudinary(file, userkey,previewId)
						if (imgUrl) {
							if (!userData["userInfo"][previewId]){
								let user_ref = ref(database,`users/${userkey}/userInfo/${previewId}`)
								set(user_ref,imgUrl);
								console.log(imgUrl)
								userData["userInfo"][previewId] = imgUrl;
								await saveData('userData', userData)
							}
							// Make sure the image is visible (especially for cover photo)
							if (previewId) {
								preview.src = getOptimizedImageUrl(imgUrl,previewId == 'cover-img-preview' ? 'L':'M');
								preview.hidden = false
							}
						}
						
					} catch (error) {console.warn(error)}
				}
			});
		}
		
		async function fileReader(file){
			// 2. Read the file
			const reader = new FileReader();
			reader.onload = async function(e) {
				// Update the src of our preview image
				img = e.target.result
			};
			reader.readAsDataURL(file);
			return img
		}

		async function promptSwitch(kind = String) {
                const textarea = document.getElementById('textprompt-'+kind);
                
                const sendButton = document.getElementById('send-button-'+kind);
                let newMode;
                const modeButton = document.getElementById('mode-button');
                const modeDropdown = document.getElementById('mode-dropdown');
                const currentModeDisplay = document.getElementById('current-mode-'+kind);
                const HEADER_REMOVE = document.getElementById('headerR-'+kind);
                loading = document.getElementById('loading-'+kind);
                
                 
				 
                
                    let isEmpty = textarea.value.trim().length === 0;
                    
                    
                    sendButton.disabled = isEmpty;

                    // Change button color based on state
                    if (isEmpty) {
                        sendButton.classList.remove('bg-[#8ab4f8]', 'text-white');
                        sendButton.classList.add('bg-[#343436]', 'text-[#7e7e7e]', 'opacity-50');
                    } else {
                        sendButton.classList.remove('bg-[#343436]', 'text-[#7e7e7e]', 'opacity-50');
                        sendButton.classList.add('bg-[#8ab4f8]', 'text-white');
                    }

              



                // --- 3. Action Handlers (Example) ---

                sendButton.addEventListener('click', async () => {
                    const promptText = textarea.value.trim();
					const space_T = Date.now()
                    if (space_T - SPACE_TIME > 2000 && promptText ) {
						SPACE_TIME = space_T;
                        textarea.value = '';
                        
                        try {
                            await chatPrompt(promptText, kind);
						}catch (e){
							textarea.value = promptText;
						} finally {
                            textarea.value = '';
                            textarea.style.height = 'auto';
                        }
                       
                    }
                });

                
                textarea.addEventListener('keydown', (e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault(); 
                        sendButton.click(); 
                    }
                }); 
        }
		
		async function startChatPolling(){
		    const hour = new Date().getHours();
		    const day = new Date().getDay();
		    const isWeekend = (day === 6 || day === 0);
		    const isHappyHour = (hour >= 17 && hour < 20);
			
			const chatD = await loadData('group_chats');
			mgy = chatD ? chatD: pathLink
			if (chatD){
				chatbox()
			} 
		    // If it's NOT the weekend AND NOT happy hour, stop.
		    if (isWeekend || isHappyHour || true){
				
			}
			
		}
		//have chat manager to manage all chat so createChatlist
		//there will be no chaos with onValue fuction
		const init = {}
		const onlineStatus = {}
		async function manageChat(newId) {
			document.getElementById('chatList').innerHTML = ''
			if(newId){
				activeKey = newId;
				chatbox(activeKey);
				switchPage('chatHome');
				firstMsg = true;
				return;
			}

			function h(chatKey,chatTitle,img){
				chat = mgy[chatKey]
				lastMsg = chat[chat.length - 1][1]
				const proImg = img || getOptimizedImageUrl(lastMsg['imgUrl'])
				createChatlist(chatTitle,{name:lastMsg.senderId,txt:lastMsg.prompt,time:lastMsg.chatId},proImg,chatKey)
				chatbox(chatKey,lastMsg)
			}
			try{
				if (!init['mgyPosts']) {
					
					chatPath = ref(database,'mgyPosts')
					onValue(chatPath, async (snapshot) =>{
						init['mgyPosts'] = true
						chat = Object.entries(snapshot.val()).reverse();
						lastMsg = chat[chat.length - 1][1]
						mgy['mgyPosts'] = chat
						chatbox('mgyPosts',lastMsg)
						await saveData('mgyUpdates',mgy)
					})
					
				}
				
			} catch (error) {console.warn(error)}
			try{
				if (!init['mgyforum']) {
					
					chatPath = ref(database,'group_chats')
					onValue(chatPath, async (snapshot) =>{
						init['mgyforum'] = true
						chat = Object.entries(snapshot.val());
						lastMsg = chat[chat.length - 1][1]
						mgy['mgyforum'] = chat
						createChatlist('MGY Forum',{name:lastMsg.senderId,txt:lastMsg.prompt,time:lastMsg.chatId},'/img/mgy.jpg','mgyforum')
						chatbox('mgyforum',lastMsg)
						await saveData('mgyUpdates',mgy)
					})
				}else{
					h('mgyforum','MGY Forum','img/mgy.jpg')
				}
			} catch (error) {console.warn(error)}
			if (userData['messageBox'] =='initialized') return
			const key_value = Object.entries(userData.messageBox)
			for (let i = 0;i<key_value.length;i++){
				const key = key_value[i][0]
				const value = key_value[i][1]
				try{
					if (!init[key]) {
						await userStatus(key)
						chatPath = ref(database,`messages/${key}`)
						onValue(chatPath, async (snapshot) =>{
							try{
								chat = Object.entries(snapshot.val());
								
								lastMsg = chat[chat.length - 1][1]
								mgy[key] = chat
								const proImg = lastMsg['imgUrl'] == '/img/mgyG.jpg'? lastMsg['imgUrl'] : getOptimizedImageUrl(lastMsg['imgUrl'])
								createChatlist(value,{name:lastMsg.senderId,txt:lastMsg.prompt,time:lastMsg.chatId},proImg,key,onlineStatus[key])
								chatbox(key,lastMsg)
								await saveData('mgyUpdates',mgy)
							}catch (e){
								console.warn('No chat: ',e)
							}
						})
						init[key] = true
					}else{
						h(key,value)
					}
					
				}
				catch (e){
					console.warn('manageChat: ',e)
				}
			}
			
			oldmgy = await loadData('mgyUpdates')
			if (!mgy['mgyPosts'] && oldmgy){
				init['mgyPosts'] = true
				init['mgyforum'] = true
				mgy = oldmgy
				chatbox('mgyPosts')
			}
			chatListSort()
		}

async function userStatus(chatKey){
	const arry = chatKey.split('-')
	const freindIndex = arry.indexOf(userkey) == 0 ? 1:0
	const StatusRef = ref(database, 'online/'+arry[freindIndex]);
	onValue(StatusRef, async (snp) =>{
		if (snp.exists()) {
			val = snp.val()
			if (val ==="online") {
				onlineStatus[chatKey] = val
			} else {
				onlineStatus[chatKey] = val === 'away' ? val: new Date(val).toGMTString().slice(5,22);
			}
		} else {
			onlineStatus[chatKey] = 'new'
		}
		if (activeKey == chatKey) activeStatusElm.textContent = onlineStatus[chatKey]
	})
}

		function stopChatPolling(){
		   
			
			off(chatPath)
		}

           

		async function chatSave(prompt, type, AI) {
		    if (AI !== 'chats') {
		        const sender = AI ? 'GIC AI' : userData.userInfo.username;
		        if(!type.includes(prompt)){
		                type.push({
		                chatId: Date.now(),
		                senderId: sender,
		                prompt: prompt 
		            });
		        }
		    } else {
				
		        
		           if(!mgy.IDs[prompt.chatId] ) {
					    type.push(prompt);
						mgy.IDs[prompt.chatId] = 1;
						await saveData('group_chats', mgy)
		          }
		           
		       
		    }
		}

	function postPre(close) {
		function h(){
			document.getElementById("post-1").innerText = textarea.value;
		}
		chatHeader = document.getElementById("chatHeader");
		if (close) {
			activeScreen = "posts"
			chatHeader.hidden = true;
			chatSpace = document.getElementById("chatsList");
			chatSpace.innerHTML = '';
			chatSpace.appendChild(makePost({},true))
			switchPage("chatHome")
			textarea.addEventListener("input", h)
		} else {
			switchPage("homePage")
			chatSpace.innerHTML = '';
			chatHeader.hidden = false;
			textarea.removeEventListener("input", h)
			return;
		} 
		
	}

		async function chatPrompt(text, kind) {
		    const hour = new Date().getHours();
		    const day = new Date().getDay();
		    if (kind === "ai") {
		        pathLink = mgy.AIchats;
		        chatSave(text, pathLink, false); 
		        try {
		            const answear = await HTTPSrequest('askQuestion', { question: text }, kind);
		            if (answear && answear[0]) {
		                chatSave(answear[1], pathLink, true); 
		                AIchatbox();
		            }
		        } catch (error) {console.warn(error)
		            showMessage("Failed to send. Please try again.",'error');
		        }
		    } else {
		        try {
					
		            const isWeekend = (day === 6 || day === 0);
				    const isHappyHour = (hour >= 17 && hour < 20);
		
				    // If it's NOT the weekend AND NOT happy hour, stop.
				    if (isWeekend || isHappyHour || true){
				        tempPost['chatId'] = Date.now()
			            tempPost['senderId'] = userData.userInfo.username
						tempPost['userkey'] = userkey
						tempPost['imgUrl'] = userData.userInfo['profile-img-preview'] || '/img/mgyG.jpg'
			            tempPost['prompt'] = text
						tempPost.types.push('textMsg')
						console.log(tempPost)
						if (activeScreen) {
							chatref = 'mgyPosts'
							activeScreen = null;
							postPre()
						} else {
							chatref = activeKey == 'mgyforum' ? 'group_chats':'messages/'+activeKey	
						}
						
			            try{
							chatPath = ref(database,chatref)
							await push(chatPath,tempPost)
							tempPost = {types: []};
							
							if(firstMsg == true){
								firstMsg = false;
								manageChat()
							}
						} catch (error) {console.warn(error)}
					}
		        } catch (error) {
					console.error("Firebase error:", error);
		            alert("Failed to send. Please try again.");
		        }
		    }
		}
		function scrollToBottom(divElement,mine){
				if(!scrolled || mine){
					scrolled = true;
					divElement.scrollTop = divElement.scrollHeight;
				}
			}

function getFriendImg(chat){
	let newFriend = chat.userkey ==  "user_m978987978i"
	if (newFriend) return
	if (activeKey == 'mgyforum') {
		activeChat.textContent = 'MGY Forrum';
		document.getElementById("active-user-img").src = '/img/mwflag.png'
		return
	}
	activeChat.textContent = userData.messageBox[activeKey] || 'New Friend';
	activeStatusElm.textContent = onlineStatus[activeKey] || 'Offline';
	activeUserImg.src = getOptimizedImageUrl(chat.imgUrl,'S')
		
}

		async function chatbox(msgKey,lastMsg) {
			console.log(msgKey)
			if (msgKey != activeKey){
				try {
					await notification.createNotification(lastMsg,getOptimizedImageUrl)
					await saveData('notifications',notification.seenMsgs)
					return
				} catch (error) {
					console.log(error)
				}
			}
			const msg = mgy[activeKey]
			const chatContainer = document.getElementById(msgKey == 'mgyPosts' ? "updates":'chatsList');
		    chatContainer.innerHTML = '';
			if (!msg)return
			
		    if (msg.length > 100) {
				const refpath = activeKey == 'mgy' ? 'group_chats/':`message/${activeKey}/`
				try{
					chatPath = ref(database,refpath+msg[0][0])
					await remove(chatPath)
				} catch (error) {console.warn(error)}
			}
			let mine = false
			const len = msg.length
		    for (let i=0; i < len; i++){
				const chat = msg[i][1]
				mine = chat.userkey === userkey
				const msgs = await createMsg(activeKey,chat,msg,i)
		        chatContainer.appendChild(msgs);
				if (!mine) {
					getFriendImg(chat)
				}
				if (i == len - 1) {
					lastSeenMsg[msgKey] = chat.chatId
					await saveData('lastseen',lastSeenMsg)
				}
		    };
		    scrollToBottom(chatContainer,mine);	
		}

async function showCourse(id){
	const courseRef = ref(database,'courses/'+id)
	const snapshot = await get(courseRef)
	if (!snapshot.exists()) {
		alert('Thanks, course does not exist.')
		return
	}
	const courseContainer = document.getElementById('courses')
	courseContainer.innerHTML = ''
	const course = snapshot.val()
	const module = Object.entries(course)
	const len = module.length
	for (let i=0; i < len; i++){
		const chat = module[i][1]
		if (i == len - 2) {
			lastSeenMsg[activeKey] = chat.chatId
			await saveData('lastseen',lastSeenMsg)
		}
		const msgs = await createMsg(activeKey,chat,module,i)
		courseContainer.appendChild(msgs);
		
	};
	document.getElementById(lastSeenMsg['courses']).scrollIntoView({ behavior: 'smooth' });

}
async function courseShortcut(id,lesson){
	await switchPage('coursesPage')
	await showCourse(id)
	document.getElementById(lesson).scrollIntoView({ behavior: 'smooth' })
}

async function listCourses() {
	const coursesRef = ref(database,'activeCourses')
	const snapshot = await get(coursesRef)
	if (! snapshot.exists()) {
		alert('Sorry we have no active course now. Check back soon!!')
		return
	}
	const courseContainer = document.getElementById('courses')
	courseContainer.innerHTML = ''
	const courses = snapshot.val()
	Object.values(courses).reverse().forEach(course =>{
		const courseItem = new Course(course.courseName,course.goal,course.img,course.id)
		courseContainer.appendChild(courseItem.coursepreveiw())
	})
}

function addYoutubeVid(id) {
	const div = document.createElement('div')
	div.style = "position:relative;padding-bottom:56.25%;height:0;overflow:hidden;"
	
	const frame = document.createElement('iframe')
	frame.src = `https://www.youtube.com/embed/${id}`
	frame.style = "position:absolute;top:0;left:0;width:100%;height:100%;display:block;"
	
	frame.setAttribute('allow', 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen')
	
	frame.setAttribute('allowfullscreen', '')
	
	console.log("embedding vid")
	div.appendChild(frame)
	
	return div
}

async function createMsg(activeKey,chat,msg,i) {
	if (oldMsg[chat["chatId"]]) {
		console.log('old')
		return oldMsg[chat["chatId"]]
	}
	let sessionDiv;
	console.log("MAKE",activeKey)
	
	if (activeKey == 'mgyPosts') {
		console.log("MAKEPOST")
		sessionDiv = makePost(chat)
	} else {
		const time =  new Date(parseInt(chat["chatId"] || Date.now())).toString().slice(4,21);
	    const me = (chat['userkey'] === userkey);
		sessionDiv = document.createElement('div');
		const img = document.createElement("img");
		img.className = "small_profile_img lazy-media";
		img.onclick = () => switchPage('profilePage',chat['userkey'])
		if (!me) {
	        sessionDiv.className = 'msg-bubble recv';
	        messager = chat.senderId;
			img.name = getOptimizedImageUrl(chat['imgUrl'],'S')
	    } else {
	        sessionDiv.className = 'msg-bubble sent';
	        messager = 'You';
			img.src = getOptimizedImageUrl(userData["userInfo"]['profile-img-preview'],'S')
			sessionDiv.ondblclick = async () =>{
				if(!confirm('This message will be deleted!')) return
				const refpath = activeKey == 'mgyforum' ? 'group_chats/':`messages/${activeKey}/`
				try{
					chatPath = ref(database,`${refpath}${msg[i][0]}`)
					await remove(chatPath)
				} catch (error) {console.warn(error)}
			};
			
	    }
	
	    const header = document.createElement('div')
		const userN = document.createElement('div')
		const chatT = document.createElement('div')
		userN.textContent = messager;
		chatT.textContent = time;
		chatT.className = 'status'
		header.appendChild(userN)
		header.appendChild(chatT)
	    const devsec = document.createElement('div')
		devsec.style = "display: flex;gap: 5px;"
		
		mediaObserver.observe(img)
		devsec.appendChild(img)
		devsec.appendChild(header);
		sessionDiv.appendChild(devsec)
		sessionDiv.id = chat["chatId"]
	}
	
	
	console.log(sessionDiv)
	const len =  chat.types.length
	for (let i=0; i < len; i++){
       await sessionDiv.appendChild(await Tswitch(chat.types[i],chat))
    }
	if (chat["utubeId"]) {
		sessionDiv.appendChild(addYoutubeVid(chat["utubeId"]))
	}
	oldMsg[chat["chatId"]] = sessionDiv;
	console.log('new')
	return sessionDiv;
}

	async function Tswitch(type,chat) {
		if (type == 'textMsg') {
			return await textMsg(chat)
		}else if (type == 'pdfMsg') {
			return pdfMsg(chat)
		}else if (type == 'videoMsg') {
			return videoMsg(chat)
		} else if (type == 'audioMsg') {
			return audioMsg(chat)
		} else if (type == 'imageMsg') {
			return imageMsg(chat)
		} 
	}

		
async function createChatlist(name, msg, img, msgKey, state) {
    if (document.getElementById("chatPage").hidden) return;

    scrolled = false;

    // Main conversation row
    const chatPresention = document.createElement('div');
    chatPresention.className = 'chat-list-item';
    chatPresention.id = String(msg.time);

    // Profile picture
    const chatImg = document.createElement('img');
    chatImg.className = 'chat-list-avatar';
    chatImg.src = img;

    // Information container
    const chatInfo = document.createElement('div');
    chatInfo.className = 'chat-list-info';

    // Name and timestamp container
    const chatHeader = document.createElement('div');
    chatHeader.className = 'chat-list-head';

    const chatName = document.createElement('p');
    chatName.className = 'chat-list-name';
    chatName.textContent = name;

    // Display time of the latest message
    const chatTime = document.createElement('time');
    chatTime.className = 'chat-list-time';

    const date = new Date(Number(msg.time));

    chatTime.textContent = Number.isNaN(date.getTime())
        ? ''
        : date.toDateString() === new Date().toDateString()
            ? date.toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit'
              })
            : date.toLocaleDateString([], {
                day: '2-digit',
                month: 'short'
              });

    chatHeader.appendChild(chatName);
    chatHeader.appendChild(chatTime);

    // Latest message preview
    const chatMsg = document.createElement('div');
    chatMsg.className = 'chat-list-preview';

    const chatCode = document.createElement('code');
    chatCode.className = 'chat-list-text';

    chatCode.innerHTML = await cleanHTML(
        `${msg.name}: ${
            msg.txt.length > 45
                ? msg.txt.slice(0, 45) + '...'
                : msg.txt
        }`
    );

    chatMsg.appendChild(chatCode);

    chatInfo.appendChild(chatHeader);
    chatInfo.appendChild(chatMsg);

    chatPresention.appendChild(chatImg);
    chatPresention.appendChild(chatInfo);

    // Open conversation when clicked
    chatPresention.onclick = async () => {
        activeKey = msgKey;
        activeChat.textContent = name;

        if (state) {
            activeStatusElm.textContent = state;
        }

        await chatbox(activeKey);
        await switchPage('chatHome');

        document.getElementById(lastSeenMsg[msgKey])
            .scrollIntoView({ behavior: 'smooth' });
    };

    document.getElementById('chatList')
        .appendChild(chatPresention);
}

function chatListSort() {
	const chatListToSort = document.getElementById("chatList");
	const chats = Array.from(chatListToSort.children);
	chats.sort((a, b) => Number(b.id) - Number(a.id));
	chatListToSort.innerHTML = ''; 
	chats.forEach(chat => chatListToSort.appendChild(chat));
}

		async function getPhoto(userKey,imgP={}){
			if (imgP['img-'+userKey]){
				return imgP['img-'+userKey]
			}
			try{
				user_ref = ref(database,'img-/'+userKey)
				const snapshot = await get(user_ref)
				const value = snapshot.val()
				if(value){
					imgP['img-'+userKey] = value
					return value
				}
			} catch (error) {
		console.warn(error)
			}
			imgP['img-'+userKey] = '/img/mwflag.png'
			return '/img/mwflag.png'	
		}

		           
		let loading           
		const stBt = document.getElementById('send-button-ai');   
		document.getElementById('prompt-container-chat').addEventListener('input',function(){
		loading = document.getElementById('loading-chat');
		promptSwitch('chat')});

	
		
        function initDB() {
			  return new Promise((resolve, reject) => {
				const openReq = indexedDB.open('MgyDB', 2);
				openReq.onupgradeneeded = e => {
				  db = e.target.result;
				  if (!db.objectStoreNames.contains('Data')) db.createObjectStore('Data');
				};
				openReq.onsuccess = e => {
				  db = e.target.result;
				 
				  resolve(db);
				};
				openReq.onerror = e => reject(e);
			  });
			}

			
			function loadData(KEY, onloadFlag) {
			  return new Promise((resolve, reject) => {
				if (!db) return reject(new Error('DB not initialized'));
				const tx = db.transaction('Data', 'readonly');
				const store = tx.objectStore('Data');
				const req = store.get(KEY);
				
				req.onsuccess = e => {
				  const val = (e.target.result === undefined) ? null : e.target.result;
					
				  if (onloadFlag === 'onload') {
					
					userData = val ? val:userData;
					
				  }
				  resolve(val);
				};
				req.onerror = e => reject(e.target.error || e);
			  });
			}

			
			function saveData(KEY, dataToSave) {
			  return new Promise((resolve, reject) => {
				if (!db) return reject(new Error('DB not initialized'));
				const tx = db.transaction('Data', 'readwrite');
				const store = tx.objectStore('Data');
				const req = store.put(dataToSave, KEY);
				req.onsuccess = () => resolve();
				req.onerror = e => reject(e.target.error || e);
			  });
			}
        setTimeout(async function (){
            try {
				

                await initDB();
				
                // Load User Data
                await loadData('userData', 'onload');
				lastSeenMsg = await loadData('lastseen') || {}
				profileUpdater(userkey)
            } catch (e) {
            }
        },10);
function linkshortcut() {
	const urlparams = new URLSearchParams(window.location.search);
	const courseId = urlparams.get('crs')
	const courselessonId = urlparams.get('lssn')
	if (courseId && courselessonId) {
		courseShortcut(courseId, courselessonId)
	}
}      
window.onload = async function(){
	try{
		userkey = await getAuth().currentUser.uid
	}catch{}
	if (!isStandalone()) {
			maybeShowInstall();
			alert('If you have not seen install button please go on menu and click download app then install that apk file. Make sure you are using uptodate chrome browser to install this app.')
		}
	registerSw()
	const params = new URLSearchParams(window.location.search);
	const sharedLink = params.get('mode')
	if (sharedLink == 'install') {
		alert('If you have not seen install button please go on menu and click download app then install that apk file. Make sure you are using uptodate chrome browser to install this app.')
	}
	await adddbListener(1)
	
	}

function adddbListener(i) {
	loading = document.getElementById("startLoading")
	loadingB = document.getElementById("startLoadingB")
	if (i == 10) {
		loadingB.style.display = 'none'
		alert('Loading failed. Please login or create account.')
		return
	}
	setTimeout(async(e) =>{
		
		try {
			
			userkey = userAuth.currentUser.uid
			loadingB.style.display = 'none'
			notification = new MGYNotification(await loadData('notifications') || {},userkey)
			onAuthStateChanged(userAuth, (user) => {
			  if (user) {
			    profileUpdater(userkey)
				manageChat()
				linkshortcut()
			    
				alert('Welcome back, '+userData.userInfo['First name'])
			  } else {
			    // No user found, show login screen
			    //switchPage('loginPage');
			  }
			});
			const mypath = ref(database,`users/${userkey}/userInfo`)
			
			onChildChanged(mypath, async (snapshot) =>{
				userData.userInfo[snapshot.key] = snapshot.val();
				console.log('Update')
				await saveData('userData',userData)
			})
			const msgpath = ref(database,`users/${userkey}/messageBox`)
			onChildAdded(msgpath, async (snapshot) =>{
				userData['messageBox'] = userData['messageBox'] == 'initialized' ? {}:userData['messageBox']
				userData.messageBox[snapshot.key] = snapshot.val();
				await saveData('userData',userData)
				console.log('Recevied')
				setTimeout(()=>{manageChat()},1000)
			})

			const myStatusRef = ref(database, 'online/'+userkey);
			set(myStatusRef, 'online');
			onDisconnect(myStatusRef).set(Date.now());
			document.addEventListener("visibilitychange", () => {
			  if (document.visibilityState === "visible") {
			    set(myStatusRef, 'online');
			  } else {
			    set(myStatusRef, Date.now()); 
			  }
			});
			checksNews()
		} catch (error) {
			loading.style.width = `${i*10}%`
			console.warn(error)
			await adddbListener(i+1)
		}
	},2500)
	
}

async function checksNews() {
	const updatePath = ref(database,'online/lastupdate')
	const snapshot = await get(updatePath)
	const updatePathC = ref(database,'online/lastupdateC')
	const snapshotC = await get(updatePathC)
	const lastTime = snapshotC.val()
	const now = Date.now()
	
	if (now - lastTime.time >= 1000*60*60*24) {
		resp = await fetch('https://mgy-edu.onrender.com/lessons', {
		      method: 'POST',
		      headers: { 'Content-Type': 'application/json' },
		      body: JSON.stringify({ message:lastTime.point })
		    });
		if (resp.ok) {
		        await set(updatePathC,{time: now, point: lastTime.point+1})
		}
		
	}

	if (now - snapshot.val() >= 1000*60*60*12) {
		await fetch('https://mgy-edu.onrender.com/ask', {
		      method: 'POST',
		      headers: { 'Content-Type': 'application/json' },
		      body: JSON.stringify({ message: 'find update'})
		    });
		await set(updatePath,now)
	}
}

function isStandalone() {
    return window.matchMedia('(display-mode: standalone)').matches
        || window.navigator.standalone === true;
}

function maybeShowInstall() {
    if (isStandalone()) return;
    if (!deferredInstallPrompt) return;   
    if (installAsked) return;                    

    installAsked = true;
	loadingB = document.getElementById("startLoadingB")
	loadingB.style.display = 'none'
    document.getElementById('install-banner').style.display = 'block';
    setTimeout(() =>{
		 document.getElementById('install-banner').style.display = 'none'; }
    ,10000)
}


async function installApp() {
    if (!deferredInstallPrompt) return;

    deferredInstallPrompt.prompt(); 
    await deferredInstallPrompt.userChoice; 

    deferredInstallPrompt = null;
	alert(`🔧 Development Notice:
	MGY is currently in beta and under active development. 
	Please be aware:
	• Features may be unstable or incomplete
	• The page may freeze or crash
	• Data may be lost during updates
	• Your feedback helps us improve!
	
	Thank you for being part of our journey! 🙏`)
    document.getElementById('install-banner').style.display = 'none';
}

function registerSw() {
    if ('serviceWorker' in navigator) {
        // Register the service worker, setting the scope to the current directory './'
        navigator.serviceWorker.register('serviceworker.js', {scope: './'})
            .then(function(registration) {
                console.log('sw is ready')
            })
            .catch(function(error) {
                console.log(error)
            });
    }
        
}


async function uploadToCloudinary(file, studentId, type,update) {
    const formData = new FormData();
    const CLOUD_NAME = "dlnnjv1ca"; 
    const UPLOAD_PRESET = "malawian-genius-youths";
    if (update) {
		try {
		    const res = await fetch('/.netlify/functions/delete-old-image', {
		        method: "POST",
		        body: JSON.stringify({
		            publicId: userData.userInfo[type] 
		        })
		    });
		
		    if (!res.ok) {
		        const errorData = await res.json();
		        throw new Error(`Server Error: ${errorData.error || res.statusText}`);
		    }
		
		    const resp = await res.json(); 
		    console.log("File deleted:", resp.result);
		} catch (error) {
		    console.error("Logic Error in uploadToCloudinary():", error);
		}
    }
    formData.append("file", file);
    formData.append("upload_preset", UPLOAD_PRESET);
    formData.append("public_id", studentId + type); 
    const ftype = file.type.split('/')[0] === 'image' ? 'image':'video'
	formData.append("resource_type", ftype);
    console.log("Sending to Cloudinary:", file.name, studentId, type);
	
    
    try {
        const response = await fetch(
            `https://api.cloudinary.com/v1_1/${CLOUD_NAME}/${ftype}/upload`,
            { method: "POST", body: formData }
        );

        const data = await response.json();
        
        // THE FIX: Check if Cloudinary rejected the upload
        if (!response.ok) {
            console.error("Cloudinary refused the upload:", data.error.message);
            // This alert will tell you exactly what is wrong!
            alert("Upload failed"); 
            return null; // Stop execution
        }
        
        const studentPhotoUrl = data.public_id;
        console.log("Uploaded! URL:", data.secure_url);
        return studentPhotoUrl;

    } catch (error) {
        console.error("Network Error:", error);
        alert('Upload failed. File is too large for now.')
        return null;
    }
}

function getOptimizedImageUrl(publicId,type,vid) {
	if('/img/mgyG.jpg' == publicId || 'img/mgyG.jpg' == publicId || ! publicId) return '/img/mgyG.jpg'
	if (publicId.startsWith('http')) return publicId
    const CLOUD_NAME = "dlnnjv1ca";
    let transformations = "/c_fill,f_auto,q_auto";
	if(type == 'L') transformations = '';
	if(type == 'M') transformations += ',w_200,h_200,r_max';
	if(type == 's') transformations += ',w_100,h_100,r_max';
	if (vid) {
		return `https://res.cloudinary.com/${CLOUD_NAME}/video/upload/ar_12:6,c_pad,q_auto,b_auto,w_480/${publicId}`;
	}
    return `https://res.cloudinary.com/${CLOUD_NAME}/image/upload${transformations}/${publicId}`;
}

let mediaRecorder;
let chucks = [];
let stream ;

const tempVideo = document.createElement('video')
const audioRecBt = document.getElementById('audioRecBt')

audioRecBt.onclick = async () => {
   

}

async function recoder(type) {
	 if (mediaRecorder && mediaRecorder.state !== 'inactive') {
        mediaRecorder.stop();
        return
    }
	const media = type == 'audio' ? {audio : true}:{audio : true, video : true}
    const stream = await navigator.mediaDevices.getUserMedia(media)
    mediaRecorder = new MediaRecorder(stream)
    chucks = [];

    mediaRecorder.ondataavailable = (event) =>{
        chucks.push(event.data)
    }

    mediaRecorder.onstop = async () =>{
        const audioBlob = new Blob(chucks, {type: `${type}/webm`})
        const fileUrl = URL.createObjectURL(audioBlob)
		//await upload(audioBlob)
        stream.getTracks().forEach(track => track.stop());
        mediaRecorder = null;
    }

    mediaRecorder.start();
}

async function takePhoto(shot) {
        if (!shot) {
            stream = navigator.mediaDevices.getUserMedia({video: true})
            tempVideo.srcObject = stream 
        } else {
              tempVideo.onloadedmetadata = async () =>{
                tempVideo.play()
    
                const canvas = document.createElement('canvas');
                canvas.width = tempVideo.videoWidth
                canvas.height = tempVideo.videoHeight
                canvas.getContext('2d').drawImage(tempVideo,0,0)
                const fileUrl = canvas.toDataURL('image/png')
                stream.getTracks.forEach(track => track.stop())
            }  
        }
        
}



const mediaObserver = new IntersectionObserver((entries,observer) => {
    entries.forEach(entry => {
        const media = entry.target;

        if (entry.isIntersecting) {
            if (!media.src || media.src === window.location.href || media.src.endsWith('/')) {
                media.src = media.name;
                media.preload = "metadata";
                try {
                    media.load();
                } catch (error) {
                    observer.unobserve(media);
                }
                console.log("Downloading :", media.name);
            }
        } else {
            try {
                media.pause();
                if (media.readyState < 4) {
                    console.log("Cancelling active download to save data:", media.name);
                    media.removeAttribute('src'); 
                    media.load();               
                } else {
                    console.log("Keeping data: Video already fully downloaded.",media.name);
                    observer.unobserve(media);
                    
                }  
            } catch (error) {
                
            }
            
        }
    });
}, { threshold: 0.5 });


document.querySelectorAll('.lazy-media').forEach(item => {
    mediaObserver.observe(item);
});

/**
 * Opens a PDF document.
 * @param {string} url - The location of the file.
 */
function openPdf(url) {
    const isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
	window.open(url, '_blank');
    if (isMobile) {
       
        //window.open(url, '_blank');
    } else {
        //createPdfModal(url);
    }
}

function createPdfModal(url) {
    let modal = document.getElementById('pdfModal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'pdfModal';
        modal.innerHTML = `
            <div style="position:fixed; top:0; left:0; width:100%; height:100%; background:rgba(0,0,0,0.8); z-index:1000; display:flex; flex-direction:column;">
                <button onclick="document.getElementById('pdfModal').style.display='none'" 
                        style="align-self:flex-end; margin:20px; color:white; background:none; border:none; font-size:30px; cursor:pointer;">&times;</button>
                <iframe id="pdfFrame" style="flex:1; border:none; margin: 0 40px 40px 40px; border-radius:8px; background:white;"></iframe>
            </div>
        `;
        document.body.appendChild(modal);
    }
    
    // Set the source and show it
    document.getElementById('pdfFrame').src = url;
    modal.style.display = 'flex';
}


function imageMsg(msg) {
    const img = document.createElement("img")
    img.preload = "none";
    img.name = getOptimizedImageUrl(msg.imageUrl,'L');
    img.className = "media-file lazy-media"
    img.alt = 'Photo'
	mediaObserver.observe(img)
    return img;
    
}

function videoMsg(msg) {
    const div = document.createElement("div")
    div.className = "msg-bubble recv"
    const vid = document.createElement("video")
    vid.preload = "none";
    vid.name = getOptimizedImageUrl(msg.videoUrl,'L',true);
    vid.className = "media-file lazy-media"
	vid.controls = true
	div.onclick = () => {
		mediaObserver.observe(vid)
	}
    return vid;
    
}

function audioMsg(msg) {
    const aud = document.createElement("audio")
    aud.preload = "none";
    aud.name = msg.audioUrl;
    aud.className = "lazy-media"
	aud.controls = true
	aud.onclick = () => {
		if(confirm('Do you want to download?')) mediaObserver.observe(aud)
	}
    return aud;
    
}

async function textMsg(msg) {
    const div = document.createElement("div")
	div.style.padding = "5px 10px"
    div.innerHTML = await cleanHTML(msg.prompt)
    return div;
    
}

function pdfMsg(msg) {
    const div = document.createElement("div")
    div.className = "file-card"
    div.innerHTML = `
        <div class="file-icon">
            <svg viewBox="0 0 24 24" width="24" height="24" stroke="currentColor" stroke-width="2" fill="none">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
                <polyline points="14 2 14 8 20 8"></polyline>
                <line x1="16" y1="13" x2="8" y2="13"></line>
                <line x1="16" y1="17" x2="8" y2="17"></line>
                <polyline points="10 9 9 9 8 9"></polyline>
            </svg>
        </div>`
    const innerDiv = document.createElement("div")
    innerDiv.className = "file-details"
    const span1 = document.createElement("span")
    span1.className = "file-name"
    span1.textContent = msg.fileName
    const span2 = document.createElement("span")
    span2.textContent = `${msg.metadata} MB • PDF Document`
    span2.className = "file-meta"
    innerDiv.appendChild(span1)
    innerDiv.appendChild(span2)
    div.appendChild(innerDiv)
    div.onclick = () => {openPdf(msg.pdfUrl)}
    return div;
    
}



const input = document.getElementById("input")
input.onchange = async () =>{
	const files = input.files
	let url;
	for (let i = 0; i < files.length; i++){
		const file = files[i]
        re = /\S*\w\//
		const fName = file.name
        typ = file.type.match(re)[0].trim()
        if (typ == 'video/') {
			url = await uploadToCloudinary(file, fName, Date.now())
			if(!url) return;
            tempPost.types.push('videoMsg')
            tempPost['videoUrl'] = url
        }else if (typ == 'audio/'){
			url = await upload(file)
			if(!url) return;
            tempPost.types.push('audioMsg')
            tempPost['audioUrl'] = url
        }else if (typ == 'image/'){
			url = await uploadToCloudinary(file, fName, Date.now())
			if(!url) return;
            tempPost.types.push('imageMsg')
            tempPost['imageUrl'] = url
        }else if (file.type == 'application/pdf'){
			url = await upload(file)
			if(!url) return;
            tempPost.types.push('pdfMsg')
            tempPost['pdfUrl'] = url
            tempPost['fileName'] = file.name
            tempPost['metadata'] = file.size/(1024 * 1024)
        }
    }
}


/**
 * Uploads any file type (Video, PDF, Img, Audio) directly to Tebi.io
 */
async function upload(file) {
    // 1. Create a unique name
	const BUCKET_NAME = 'mgy'
    const fileName = file.name
    
    try {
        // 2. Ask our Netlify function for a "permission slip" (Signed URL)
        const tokenResponse = await fetch('/.netlify/functions/get-signed-url', {
            method: 'POST',
            body: JSON.stringify({
                fileName: fileName,
                contentType: file.type
            })
        });

        const { uploadUrl } = await tokenResponse.json();
        const uploadResponse = await fetch(uploadUrl, {
            method: 'PUT',
            headers: { 'Content-Type': file.type, 'x-amz-acl': 'public-read' },
            body: file
        });

        if (!uploadResponse.ok) throw new Error('Upload to Tebi failed');

        // 4. Construct the final public URL
        const finalUrl = `https://s3.tebi.io/${BUCKET_NAME}/${fileName}`;
        console.log("Success! File is at:", finalUrl);
        return finalUrl;

    } catch (err) {
		alert('Upload failed. File is too large for now.')
        console.error("Logic Error:", err);
    }
}


function makePost(post,preview){
	const tm = new Date(post["chatId"] || Date.now()).toGMTString().slice(5,22);
	div = document.createElement('div');
	div.style = "min-height: 225px; background: white;";
	div.className = 'post'
	card = document.createElement('div');
	card.className = 'card';
	card.style.padding = "2px 10px"
	postBox = document.createElement('div');
	postBox.className = "post-box"
	img = document.createElement('img');
	img.className = "small_profile_img lazy-media";
	img.style = "border-radius: 50%";
	img.name = getOptimizedImageUrl(post['imgUrl'],'S') || getOptimizedImageUrl(userData.userInfo['profile-img-preview'] || '/img/mgyG.jpg','S');
	img.onclick = () =>{switchPage('profilePage',post['userkey'])};
	mediaObserver.observe(img)
	cont = document.createElement('div');
	Uname = document.createElement('p');
	Uname.textContent = post["senderId"] || userData.userInfo["username"]+ ' post';
	time = document.createElement('p');
	time.className = 'status';
	time.textContent = tm;
	feed = document.createElement('div');
	feed.className = "feed";
	if (preview) feed.id = "post-1";

	cont.append(Uname,time);
	postBox.append(img,cont);
	card.append(postBox);
	div.append(card,feed);
	return div;
}

function whereAppOpen() {
	const ua = window.navigator.userAgent.toLowerCase();
	const signatures = ['fbav', 'instagram', 'whatsapp', 'fban', 'wv', 'linkedinapp', 'fbss', 'fb_iab'];
	if (signatures.some(s => ua.includes(s))) {
		document.getElementById("warn-banner").style.display = 'block';
	}
}

async function cleanHTML(input) {
	try {
		const clean = DOMPurify.sanitize(input, {
		    ADD_TAGS: ['iframe'],
		    ADD_ATTR: [
		        'allow',
		        'allowfullscreen',
		        'frameborder',
		        'scrolling'
		    ]
		});
		const htmlOutput = await marked.parse(clean, { async: true });
		return htmlOutput	
	} catch (error) {
		console.log(error)
	}
	
}









const intro = `# 🚀 Synergy Established!

Welcome to a new connection in the **MGY Hub**. You are now messaging a fellow **Genius**. Great things happen when Malawian Genius Youths start talking.

---

### 🧊 Break the Ice
Not sure how to start? Try one of these:
* 💻 **"What project or programming language are you working on lately?"**
* 🎓 **"Which university or course are you aiming for this year?"**
* 💡 **"If you could automate one daily task in Malawi, what would it be?"**
* 🛠️ **"What's the coolest thing you've built or learned this month?"**

---

> **Community Tip:** Stay respectful and stay curious. The future is built on collaboration.

**Start the conversation below!** 👇`
